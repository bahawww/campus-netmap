// Declarative WebMCP helpers: cuma atribut HTML, jadi aman (tidak berefek) di browser tanpa WebMCP.

export interface WebMCPFormOptions {
  name: string
  description: string
  autoSubmit?: boolean
}

export function webmcpFormProps({ name, description, autoSubmit = false }: WebMCPFormOptions): Record<string, string> {
  const attrs: Record<string, string> = {
    toolname: name,
    tooldescription: description,
  }
  if (autoSubmit) attrs.toolautosubmit = ''
  return attrs
}

export function webmcpParamProps(description: string): Record<string, string> {
  return { toolparamdescription: description }
}
