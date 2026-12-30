/* Parallel ICMP echo sweep: one datagram socket, one echo per target, ~2 s miss timeout.
 * stdin: one host per line. stdout: "<host> UP <rtt_ms>" or "<host> DOWN".
 * Exit 3 = ICMP sockets unavailable (caller falls back to ping). */
#define _POSIX_C_SOURCE 200809L
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netinet/ip_icmp.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

#define MAX_TARGETS 8192
#define MAX_HOST 128

typedef struct {
  char ip[MAX_HOST];
  struct sockaddr_in addr;
  int resolved, sent, done, up;
  double tsend, rtt;
} Target;

static double now_ms(void) {
  struct timespec ts;
  clock_gettime(CLOCK_MONOTONIC, &ts);
  return ts.tv_sec * 1000.0 + ts.tv_nsec / 1e6;
}

static unsigned short csum(const void *data, int len) {
  const unsigned short *p = data;
  unsigned int sum = 0;
  while (len > 1) {
    sum += *p++;
    len -= 2;
  }
  if (len) sum += *(const unsigned char *)p;
  while (sum >> 16) sum = (sum & 0xffff) + (sum >> 16);
  return (unsigned short)~sum;
}

static int host_ok(const char *s) {
  size_t n = strlen(s);
  if (n < 1 || n > 100) return 0;
  unsigned char c = (unsigned char)s[0];
  if (!((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z'))) return 0;
  for (size_t i = 1; i < n; i++) {
    c = (unsigned char)s[i];
    if (!((c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c == '.' || c == ':' || c == '-'))
      return 0;
  }
  return 1;
}

static void drain(int fd, Target *tg, int ntg, int *left) {
  for (;;) {
    unsigned char buf[512];
    struct sockaddr_in src;
    socklen_t sl = sizeof src;
    ssize_t r = recvfrom(fd, buf, sizeof buf, 0, (struct sockaddr *)&src, &sl);
    if (r < 0) return;
    struct icmphdr *ic = NULL;
    if (r >= (ssize_t)sizeof(struct icmphdr) && buf[0] == ICMP_ECHOREPLY) ic = (struct icmphdr *)buf;
    else if (r >= 20 + (ssize_t)sizeof(struct icmphdr)) ic = (struct icmphdr *)(buf + ((buf[0] & 0x0f) * 4));
    if (!ic || ic->type != ICMP_ECHOREPLY) continue;
    unsigned short seq = ntohs(ic->un.echo.sequence);
    if (seq < 1 || seq > ntg) continue;
    Target *t = &tg[seq - 1];
    if (t->done || !t->sent) continue;
    if (src.sin_addr.s_addr != t->addr.sin_addr.s_addr) continue;
    t->up = 1;
    t->done = 1;
    t->rtt = now_ms() - t->tsend;
    (*left)--;
  }
}

static void expire(Target *tg, int ntg, int timeout_ms, int *left) {
  double now = now_ms();
  for (int k = 0; k < ntg; k++) {
    if (!tg[k].sent || tg[k].done) continue;
    if (now >= tg[k].tsend + timeout_ms) {
      tg[k].done = 1;
      (*left)--;
    }
  }
}

int main(int argc, char **argv) {
  int timeout_ms = 2000;
  int pace_us = -1; /* -1 = auto */
  for (int i = 1; i < argc; i++) {
    if (!strcmp(argv[i], "-t") && i + 1 < argc) timeout_ms = atoi(argv[++i]);
    else if (!strcmp(argv[i], "-i") && i + 1 < argc) pace_us = atoi(argv[++i]);
    else {
      fprintf(stderr, "usage: icmp-sweep [-t ms] [-i pace_us]\n");
      return 2;
    }
  }
  if (timeout_ms < 200) timeout_ms = 200;
  if (timeout_ms > 10000) timeout_ms = 10000;

  Target *tg = calloc(MAX_TARGETS, sizeof(Target));
  if (!tg) return 2;
  int ntg = 0;
  char line[256];
  while (fgets(line, sizeof line, stdin)) {
    size_t n = strlen(line);
    while (n && (line[n - 1] == '\n' || line[n - 1] == '\r')) line[--n] = 0;
    if (!n) continue;
    if (ntg >= MAX_TARGETS) break;
    Target *t = &tg[ntg];
    snprintf(t->ip, sizeof t->ip, "%s", line);
    if (host_ok(line)) {
      struct addrinfo hints, *res = NULL;
      memset(&hints, 0, sizeof hints);
      hints.ai_family = AF_INET;
      hints.ai_socktype = SOCK_DGRAM;
      if (getaddrinfo(line, NULL, &hints, &res) == 0 && res) {
        t->addr = *(struct sockaddr_in *)res->ai_addr;
        t->resolved = 1;
        freeaddrinfo(res);
      }
    }
    ntg++;
  }
  if (ntg == 0) {
    free(tg);
    return 0;
  }
  if (pace_us < 0) pace_us = ntg > 512 ? 250 : 0;

  int fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_ICMP);
  if (fd < 0) {
    perror("icmp-sweep");
    free(tg);
    return 3;
  }
  int fl = fcntl(fd, F_GETFL, 0);
  if (fl >= 0) fcntl(fd, F_SETFL, fl | O_NONBLOCK);
  int rcv = 4 * 1024 * 1024;
  setsockopt(fd, SOL_SOCKET, SO_RCVBUF, &rcv, sizeof rcv);

  unsigned short ident = (unsigned short)(getpid() & 0xffff);
  int left = 0;
  for (int k = 0; k < ntg; k++) {
    if (!tg[k].resolved) {
      tg[k].done = 1;
      continue;
    }
    unsigned char pkt[64];
    memset(pkt, 0, sizeof pkt);
    struct icmphdr *ic = (struct icmphdr *)pkt;
    ic->type = ICMP_ECHO;
    ic->un.echo.id = htons(ident);
    ic->un.echo.sequence = htons((unsigned short)(k + 1));
    ic->checksum = csum(pkt, (int)sizeof pkt);
    tg[k].tsend = now_ms();
    if (sendto(fd, pkt, sizeof pkt, 0, (struct sockaddr *)&tg[k].addr, sizeof tg[k].addr) < 0) {
      tg[k].done = 1;
    } else {
      tg[k].sent = 1;
      left++;
    }
    drain(fd, tg, ntg, &left);
    expire(tg, ntg, timeout_ms, &left);
    if (pace_us > 0) {
      struct pollfd pfd = { .fd = fd, .events = POLLIN };
      int ms = pace_us / 1000;
      if (ms > 0) poll(&pfd, 1, ms);
      if (pace_us % 1000) {
        struct timespec sl = { .tv_sec = 0, .tv_nsec = (long)(pace_us % 1000) * 1000L };
        nanosleep(&sl, NULL);
      }
      drain(fd, tg, ntg, &left);
    }
  }

  while (left > 0) {
    expire(tg, ntg, timeout_ms, &left);
    if (left <= 0) break;
    struct pollfd pfd = { .fd = fd, .events = POLLIN };
    poll(&pfd, 1, 20);
    drain(fd, tg, ntg, &left);
  }

  for (int k = 0; k < ntg; k++) {
    if (tg[k].up) printf("%s UP %.3f\n", tg[k].ip, tg[k].rtt);
    else printf("%s DOWN\n", tg[k].ip);
  }
  close(fd);
  free(tg);
  return 0;
}
