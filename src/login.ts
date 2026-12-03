import { padlock } from '@lucasmarkes/hairline'

// Halaman login dirender server (server/auth.ts); figur hanya menjawab penunjuk, tanpa putar otomatis.
const el = document.getElementById('login-fig')
if (el) padlock(el, { label: 'Gembok: bergerak mengikuti penunjuk', theme: 'auto' })
