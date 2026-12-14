// Opsi compiler StyleX app, dipakai vite.config.ts, vitest.config.ts, dan tests/properties/stylexPrefix.prop.test.ts.
// classNamePrefix 'nm', bukan 'x' bawaan: Astryx dikirim sudah terkompilasi dengan awalan 'x', jadi gaya app yang kebetulan
// sama (maxWidth: 'none') menghasilkan nama kelas yang sama persis. Salinan app ada di layer stylex (di atas astryx-base)
// dan menimpa aturan bersyarat Astryx pada kelas itu (SegmentedControl :has(...) max-width 100% jadi none).
export const stylexOptions = { classNamePrefix: 'nm' } as const
