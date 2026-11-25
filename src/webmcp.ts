// Declarative WebMCP helpers with graceful feature detection.
// Safe no-op in browsers without WebMCP support.

export function isWebMCPSupported(): boolean {
  if (typeof window === 'undefined') return false
  return (
    (typeof navigator !== 'undefined' && 'modelContext' in navigator) ||
    (typeof document !== 'undefined' && 'modelContext' in document)
  )
}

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
