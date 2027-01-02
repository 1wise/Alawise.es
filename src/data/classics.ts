/** Revisión de la obra original, independiente de los derechos de edición o traducción.
 * La aprobación bibliográfica NO cambia rightsStatus ni habilita exportar texto.
 */
export type ClassicApproval = { era: string; source: string };
const pg = (id: number) => 'https://www.gutenberg.org/ebooks/' + id;
export const CLASSIC_ORIGINALS: Readonly<Record<string, ClassicApproval>> = {
  'codigo-de-hammurabi': {era:'c. 1750 a. C.',source:'https://www.louvre.fr/en/the-code-of-hammurabi'},
  'divina-comedia': {era:'Dante, 1265–1321',source:pg(57303)},
  'divina-commedia': {era:'Dante, 1265–1321',source:pg(57303)},
  'don-quijote-de-la-mancha': {era:'Cervantes, 1547–1616',source:pg(2000)},
  'el-arte-de-la-guerra': {era:'Tratado clásico chino',source:pg(17405)},
  'el-camino-del-wise': {era:'Obra de base: Tao Te Ching, China antigua',source:pg(216)},
  'the-way-of-the-wise': {era:'Obra de base: Tao Te Ching, China antigua',source:pg(216)},
  'el-principe': {era:'Maquiavelo, 1469–1527',source:pg(26253)},
  'el-profeta': {era:'Kahlil Gibran, 1883–1931; original de 1923',source:pg(58585)},
  'ezequiel': {era:'Tradición bíblica antigua',source:pg(10)},
  'if-si': {era:'Rudyard Kipling, 1865–1936',source:pg(23967)},
  'kempis': {era:'Tomás de Kempis, 1380–1471',source:pg(1653)},
  'de-imitatione-christi': {era:'Tomás de Kempis, 1380–1471',source:pg(1653)},
  'kalevalan-runot': {era:'Elias Lönnrot, 1802–1884; Kalevala de 1849',source:pg(7000)},
  'les-fleurs-du-mal': {era:'Charles Baudelaire, 1821–1867',source:pg(6099)},
  'midsummer-nights-dream': {era:'William Shakespeare, 1564–1616',source:pg(1514)},
  'nostredame': {era:'Michel de Nostredame, 1503–1566',source:pg(79378)},
  'on-the-art-of-war': {era:'Maquiavelo, 1469–1527',source:pg(15772)},
  'dellarte-della-guerra': {era:'Maquiavelo, 1469–1527',source:pg(15772)},
  'rig-vedas': {era:'Tradición védica antigua',source:'https://www.unesco.org/en/memory-world/rigveda'},
  'the-light-of-asia': {era:'Edwin Arnold, 1832–1904; original de 1879',source:pg(8920)},
  'the-book-of-changes': {era:'I Ching, tradición clásica china',source:pg(25501)},
  'der-zauberlehrling': {era:'Goethe, 1749–1832; edición 1798',source:'https://de.wikisource.org/wiki/Der_Zauberlehrling'},
  'fables-de-la-fontaine': {era:'Jean de La Fontaine, 1621–1695',source:pg(17941)},
  'edipo-rey-oedipus-the-king': {era:'Sófocles, Grecia clásica',source:pg(31)},
  'silver-blaze': {era:'Arthur Conan Doyle, 1859–1930',source:pg(834)},
  'aesop-fables': {era:'Esopo, tradición antigua',source:pg(19994)},
  'bremen-town-musicians': {era:'Hermanos Grimm, siglo XIX',source:pg(19068)},
  'the-emperors-new-clothes': {era:'Hans Christian Andersen, 1805–1875',source:pg(1597)},
  'the-purloined-letter': {era:'Edgar Allan Poe, 1809–1849',source:pg(2148)},
  'through-the-looking-glass': {era:'Lewis Carroll, 1832–1898',source:pg(12)},
};
export function originalApproval(slug: string): ClassicApproval | undefined {
  return Object.hasOwn(CLASSIC_ORIGINALS, slug) ? CLASSIC_ORIGINALS[slug] : undefined;
}
