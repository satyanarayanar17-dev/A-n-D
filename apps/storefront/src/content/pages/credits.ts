/**
 * Credits and licence notices. Keep every entry accurate: the interface icons are licensed CC BY 4.0
 * and must stay attributed (this page replaces the old /help#credits anchor), and the bundled fonts
 * and libraries carry their own licence notices.
 */
export interface CreditLink { label: string; href: string }
export interface CreditItem {
  id: string;
  title: string;
  paragraphs: readonly string[];
  links: readonly CreditLink[];
  /** An npm package this credit covers, so a test can check every shipped library is credited. */
  packages?: readonly string[];
}

export const CREDITS = {
  meta: {
    title: 'Credits',
    description: 'Credits and licence notices for the icons, fonts, materials, software and temporary images used by Angels & Demons.',
  },
  head: {
    eyebrow: 'Credits',
    title: 'Made with *care,* and some help.',
    lead: 'Thanks to the people whose work this site stands on. Licence notices are kept here, as they must be.',
  },
  items: [
    {
      id: 'icons',
      title: 'Interface icons',
      paragraphs: [
        'Interface icons: Solar by 480 Design, licensed under CC BY 4.0. Recoloured for Angels & Demons; the underlying shapes are unchanged.',
      ],
      links: [
        { label: 'Solar by 480 Design', href: 'https://icon-sets.iconify.design/solar/' },
        { label: 'CC BY 4.0 licence', href: 'https://creativecommons.org/licenses/by/4.0/' },
        { label: 'Solar icon set on GitHub', href: 'https://github.com/480-Design/Solar-Icon-Set' },
        { label: 'Attribution notice', href: '/media/icons/ATTRIBUTION.txt' },
      ],
    },
    {
      id: 'fonts',
      title: 'Fonts',
      paragraphs: [
        'Headlines are set in Cormorant Garamond and text in DM Sans, both used under the SIL Open Font License, Version 1.1.',
        'Cormorant is copyright The Cormorant Project Authors. DM Sans is copyright The DM Sans Project Authors.',
      ],
      links: [
        { label: 'Cormorant', href: 'https://github.com/CatharsisFonts/Cormorant' },
        { label: 'DM Sans', href: 'https://github.com/googlefonts/dm-fonts' },
        { label: 'Cormorant licence text', href: '/legacy/preview/fonts/cormorant-garamond-LICENSE.txt' },
        { label: 'DM Sans licence text', href: '/legacy/preview/fonts/dm-sans-LICENSE.txt' },
      ],
    },
    {
      id: 'three',
      title: 'The 3D house',
      paragraphs: ['The rooms and the garments are drawn live with three.js, used under the MIT licence. Copyright the three.js authors.'],
      links: [{ label: 'three.js', href: 'https://threejs.org/' }],
      packages: ['three'],
    },
    {
      id: 'materials',
      title: 'Stone, wood and cloth',
      paragraphs: [
        'The surfaces of the rooms begin as scanned materials from ambientCG and Poly Haven, given to everyone under CC0 1.0. The rooms, the sculptures and the garments themselves were made for Angels & Demons.',
        'To show every print at the size of a real shirt, the original pictures were enlarged with Real-ESRGAN, used under the BSD 3-Clause licence. Copyright Xintao Wang.',
      ],
      links: [
        { label: 'ambientCG', href: 'https://ambientcg.com/' },
        { label: 'Poly Haven', href: 'https://polyhaven.com/' },
        { label: 'CC0 1.0', href: 'https://creativecommons.org/publicdomain/zero/1.0/' },
        { label: 'Real-ESRGAN', href: 'https://github.com/xinntao/Real-ESRGAN' },
      ],
    },
    {
      id: 'framework',
      title: 'Built with',
      paragraphs: ['The site is built with Next.js and React, both used under the MIT licence.'],
      links: [
        { label: 'Next.js', href: 'https://nextjs.org/' },
        { label: 'React', href: 'https://react.dev/' },
      ],
      packages: ['next', 'react', 'react-dom'],
    },
    {
      id: 'images',
      title: 'Temporary Lookbook images',
      paragraphs: [
        'Until photography with real people is ready, the Lookbook shows concept images made for A&D with an image-generation tool. The people in them are not real. Each image carries a “Temporary image” tag, and they will be replaced.',
      ],
      links: [{ label: 'Open the Lookbook', href: '/lookbook' }],
    },
  ] as readonly CreditItem[],
} as const;
