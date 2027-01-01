export type FontCategory =
  | 'All'
  | 'Hindi / Devanagari'
  | 'Bold Display'
  | 'Modern Sans'
  | 'Editorial Serif'
  | 'Shayari & Script'
  | 'Monospace';

export interface GoogleFontItem {
  family: string;
  category: Exclude<FontCategory, 'All'>;
  weights: string;
  supportsDevanagari?: boolean;
}

const DEVANAGARI_FONTS: string[] = [
  'Noto Sans Devanagari', 'Noto Serif Devanagari', 'Poppins', 'Teko', 'Hind', 'Mukta',
  'Kalam', 'Rozha One', 'Tiro Devanagari Hindi', 'Yatra One', 'Karma', 'Tillana',
  'Khand', 'Martel', 'Martel Sans', 'Pragati Narrow', 'Sarala', 'Sumana',
  'Sura', 'Halant', 'Eczar', 'Arya', 'Asar', 'Amita', 'Dekko', 'Gotu',
  'Jaldi', 'Kadwa', 'Khula', 'Kurale', 'Laila', 'Modak', 'Palanquin',
  'Palanquin Dark', 'Rhodium Libre', 'Sahitya', 'Shrikhand', 'Vesper Libre',
  'Yantramanav', 'Anek Devanagari', 'Baloo 2', 'Biryani', 'Cambay', 'Gajraj One',
  'Glegoo', 'Gotu', 'Inknut Antiqua', 'Kalam', 'Mukta Vaani', 'Rajdhani',
];

const BOLD_DISPLAY_FONTS: string[] = [
  'Anton', 'Bebas Neue', 'Oswald', 'Bangers', 'Black Ops One', 'Bungee',
  'Archivo Black', 'Rubik Mono One', 'Russo One', 'Righteous', 'Titan One',
  'Passion One', 'Staatliches', 'Alfa Slab One', 'Bowlby One SC', 'Changa One',
  'Fugaz One', 'Graduate', 'Impact', 'Lilita One', 'Lobster', 'Luckiest Guy',
  'Monoton', 'Permanent Marker', 'Press Start 2P', 'Racing Sans One', 'Rammetto One',
  'Rowdies', 'Rubik Glitch', 'Shojumaru', 'Sigmar One', 'Special Elite',
  'Squada One', 'Syne', 'Ultra', 'Unbounded', 'Big Shoulders Display', 'Bakbak One',
  'Barlow Condensed', 'Antonio', 'Bebas Neue', 'Bricolage Grotesque', 'Bungee Inline',
  'Bungee Shade', 'Carter One', 'Coda', 'Concert One', 'Contrail One', 'Creepster',
  'Days One', 'Dela Gothic One', 'Do Hyeon', 'Faster One', 'Francois One',
  'Fredoka', 'Germania One', 'Gravitas One', 'Holtwood One SC', 'Jockey One',
  'Jua', 'Keania One', 'Kelly Slab', 'Knewave', 'Koulen', 'Lemon',
  'Limelight', 'Mochiy Pop One', 'New Rocker', 'Nosifer', 'Odibee Sans',
  'Orelega One', 'Patua One', 'Paytone One', 'Potta One', 'Prosto One',
  'Quantico', 'Reggae One', 'RocknRoll One', 'Rye', 'Saira Condensed',
  'Saira Stencil One', 'Secular One', 'Seymour One', 'Shrikhand', 'Slackey',
  'Smokum', 'Sniglet', 'Sonsie One', 'Spicy Rice', 'Stardos Stencil',
  'Syncopate', 'Trade Winds', 'Train One', 'Unlock', 'Vampiro One',
  'Viga', 'Wallpoet', 'Yeseva One', 'ZCOOL QingKe HuangYou', 'Zen Dots',
];

const MODERN_SANS_FONTS: string[] = [
  'Outfit', 'DM Sans', 'Plus Jakarta Sans', 'Manrope', 'Urbanist', 'Montserrat',
  'Inter', 'Work Sans', 'Nunito', 'Nunito Sans', 'Raleway', 'Rubik',
  'Quicksand', 'Mulish', 'Barlow', 'Kanit', 'Heebo', 'Oxygen',
  'Karla', 'Cabin', 'Arimo', 'Public Sans', 'Lexend', 'Sora',
  'Space Grotesk', 'Jost', 'Figtree', 'Red Hat Display', 'Albert Sans', 'Be Vietnam Pro',
  'Archivo', 'Asap', 'Assistant', 'Atkinson Hyperlegible', 'Balsamiq Sans', 'Bellota Text',
  'Catamaran', 'Chakra Petch', 'Chivo', 'Comfortaa', 'Commissioner', 'Dosis',
  'Encode Sans', 'Epilogue', 'Exo', 'Exo 2', 'Fira Sans', 'Gantari',
  'Geologica', 'Gudea', 'Hanken Grotesk', 'Hammersmith One', 'Harmattan', 'Hind Madurai',
  'Hind Siliguri', 'IBM Plex Sans', 'Istok Web', 'Josefin Sans', 'Jura', 'Kumbh Sans',
  'Lato', 'League Spartan', 'M PLUS 1p', 'M PLUS Rounded 1c', 'Maven Pro', 'Monda',
  'Nanum Gothic', 'Nobile', 'Noticia Text', 'Noto Sans', 'Nunito', 'Onest',
  'Open Sans', 'Overpass', 'PT Sans', 'Pathway Extreme', 'Pavanam', 'Pontano Sans',
  'Prompt', 'Questrial', 'Readex Pro', 'Roboto', 'Ropa Sans', 'Saira',
  'Schibsted Grotesk', 'Sen', 'Signika', 'Sofia Sans', 'Source Sans 3', 'Spline Sans',
  'Tajawal', 'Titillium Web', 'Ubuntu', 'Varela Round', 'Vollkorn', 'Yanone Kaffeesatz',
];

const EDITORIAL_SERIF_FONTS: string[] = [
  'Playfair Display', 'Fraunces', 'Cormorant Garamond', 'Lora', 'Merriweather', 'Cinzel',
  'Bodoni Moda', 'Libre Baskerville', 'EB Garamond', 'Source Serif 4', 'Crimson Pro', 'Spectral',
  'PT Serif', 'Bitter', 'Arvo', 'Domine', 'Rokkitt', 'Zilla Slab',
  'Abril Fatface', 'Alegreya', 'Amiri', 'Antic Didone', 'Baskervville', 'Cardo',
  'Caudex', 'Cinzel Decorative', 'Cormorant', 'Cormorant Infant', 'Crete Round', 'David Libre',
  'Della Respira', 'Elsie', 'Faustina', 'Frank Ruhl Libre', 'Gelasio', 'Gilda Display',
  'GFS Didot', 'Gloria Hallelujah', 'Gowun Batang', 'Habibi', 'Instrument Serif', 'Italiana',
  'Josefin Slab', 'Junge', 'Literata', 'Lustria', 'Marcellus', 'Markazi Text',
  'Mate', 'Newsreader', 'Old Standard TT', 'Oranienbaum', 'Ovo', 'Petrona',
  'Philosopher', 'Piazzolla', 'Prata', 'Quattrocento', 'Radley', 'Rufina',
  'Sorts Mill Goudy', 'Stoke', 'Taviraj', 'Trirong', 'Unna', 'Vidaloka',
];

const SHAYARI_SCRIPT_FONTS: string[] = [
  'Pacifico', 'Dancing Script', 'Great Vibes', 'Satisfy', 'Caveat', 'Sacramento',
  'Kaushan Script', 'Yellowtail', 'Cookie', 'Courgette', 'Allura', 'Alex Brush',
  'Amatic SC', 'Architects Daughter', 'Bad Script', 'Berkshire Swash', 'Bilbo Swash Caps', 'Calligraffitti',
  'Covered By Your Grace', 'Damion', 'Delicious Handrawn', 'Euphoria Script', 'Give You Glory', 'Homemade Apple',
  'Indie Flower', 'Italianno', 'Kalam', 'La Belle Aurore', 'Leckerli One', 'Marck Script',
  'Merienda', 'Mr Dafoe', 'Mrs Saint Delafield', 'Nanum Pen Script', 'Neucha', 'Nothing You Could Do',
  'Parisienne', 'Patrick Hand', 'Pinyon Script', 'Reenie Beanie', 'Rochester', 'Rock Salt',
  'Rouge Script', 'Shadows Into Light', 'Shrikhand', 'Sofia', 'Tangerine', 'Zeyada',
];

const MONOSPACE_FONTS: string[] = [
  'JetBrains Mono', 'Fira Code', 'IBM Plex Mono', 'Space Mono', 'Source Code Pro', 'Roboto Mono',
  'Inconsolata', 'Share Tech Mono', 'Ubuntu Mono', 'VT323', 'Courier Prime', 'Cousine',
  'DM Mono', 'Overpass Mono', 'PT Mono', 'Red Hat Mono', 'Spline Sans Mono', 'Syne Mono',
  'Anonymous Pro', 'Azeret Mono', 'B612 Mono', 'Chivo Mono', 'Fragment Mono', 'Major Mono Display',
  'Martian Mono', 'Nanum Gothic Coding', 'Nova Mono', 'Oxygen Mono', 'Sono', 'Xanh Mono',
];

const buildCatalog = (): GoogleFontItem[] => {
  const seen = new Set<string>();
  const items: GoogleFontItem[] = [];

  const pushGroup = (
    list: string[],
    category: Exclude<FontCategory, 'All'>,
    weights: string,
    supportsDevanagari = false,
  ) => {
    for (const family of list) {
      if (seen.has(family)) continue;
      seen.add(family);
      items.push({family, category, weights, supportsDevanagari});
    }
  };

  pushGroup(DEVANAGARI_FONTS, 'Hindi / Devanagari', '400;600;700;800', true);
  pushGroup(BOLD_DISPLAY_FONTS, 'Bold Display', '400;700', false);
  pushGroup(MODERN_SANS_FONTS, 'Modern Sans', '400;600;700;800', false);
  pushGroup(EDITORIAL_SERIF_FONTS, 'Editorial Serif', '400;600;700', false);
  pushGroup(SHAYARI_SCRIPT_FONTS, 'Shayari & Script', '400;600;700', false);
  pushGroup(MONOSPACE_FONTS, 'Monospace', '400;500;700', false);

  return items;
};

export const GOOGLE_FONTS_CATALOG: GoogleFontItem[] = buildCatalog();

const loadedFonts = new Set<string>([
  'Anton',
  'Cormorant Garamond',
  'DM Sans',
  'Dancing Script',
  'JetBrains Mono',
  'Kalam',
  'Noto Sans Devanagari',
  'Outfit',
  'Playfair Display',
  'Plus Jakarta Sans',
  'Poppins',
  'Rozha One',
  'Teko',
]);

const PRESET_CORE_FONTS = [
  'Anton',
  'Playfair Display',
  'Cormorant Garamond',
  'Dancing Script',
  'Plus Jakarta Sans',
  'Outfit',
  'Poppins',
  'Kalam',
  'Rozha One',
  'Teko',
  'JetBrains Mono',
  'Noto Sans Devanagari',
];

export async function ensureGoogleFontLoaded(family: string): Promise<void> {
  if (!family || typeof document === 'undefined') return;
  if (!loadedFonts.has(family)) {
    loadedFonts.add(family);
    const meta = GOOGLE_FONTS_CATALOG.find((f) => f.family === family);
    const weights = meta?.weights || '400;600;700;800';
    const encoded = encodeURIComponent(family).replace(/%20/g, '+');
    const href = `https://fonts.googleapis.com/css2?family=${encoded}:wght@${weights}&display=swap`;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
  }
  try {
    await Promise.allSettled([
      document.fonts.load(`400 40px "${family}"`),
      document.fonts.load(`700 40px "${family}"`),
      document.fonts.load(`800 40px "${family}"`),
      document.fonts.load(`700 40px "Noto Sans Devanagari"`),
    ]);
    await document.fonts.ready;
  } catch {
    // Graceful fallback if font CSS is offline
  }
}

export async function ensurePresetFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined') return;
  try {
    await Promise.allSettled(
      PRESET_CORE_FONTS.flatMap((f) => [
        document.fonts.load(`600 40px "${f}"`),
        document.fonts.load(`700 40px "${f}"`),
      ]),
    );
    await document.fonts.ready;
  } catch {
    // Graceful fallback
  }
}
