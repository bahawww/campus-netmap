/** @jest-environment @happy-dom/jest-environment */
import './setup'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger, Collapsible, CollapsibleContent, CollapsibleTrigger, ScrollArea, Separator, Slider, Textarea } from '../../src/ui/index'

afterEach(cleanup)

describe('komponen shadcn (Base UI)', () => {
  it('Accordion membuka panel lewat pemicu', () => {
    render(<Accordion><AccordionItem value="a"><AccordionTrigger>Judul</AccordionTrigger><AccordionContent>Isi</AccordionContent></AccordionItem></Accordion>)
    const t = screen.getByRole('button', { name: 'Judul' })
    expect(t.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(t)
    expect(t.getAttribute('aria-expanded')).toBe('true')
  })
  it('Collapsible, Separator, ScrollArea, Slider, Textarea dirender', () => {
    render(<><Collapsible><CollapsibleTrigger>Buka</CollapsibleTrigger><CollapsibleContent>x</CollapsibleContent></Collapsible><Separator /><ScrollArea><p>isi</p></ScrollArea><Slider defaultValue={[30]} aria-label="Volume" /><Textarea aria-label="Catatan" /></>)
    expect(screen.getByRole('separator')).toBeTruthy()
    expect(document.querySelector('[data-slot="slider-thumb"]')).toBeTruthy()
    expect(screen.getByRole('textbox', { name: 'Catatan' }).tagName).toBe('TEXTAREA')
  })
})
