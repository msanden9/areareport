import { render } from 'preact';
import { configure } from '@areareport/core';
import '@fontsource/bricolage-grotesque/700.css';
import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles.css';
import { App } from './app/App';

let storage: Storage | null = null;
try { storage = window.localStorage; storage.getItem('x'); } catch { storage = null; }

configure({
  storage,
  dataBaseUrl: `${import.meta.env.BASE_URL}data/`,
  // LERC decoding (noise outside the pre-built box) loads its wasm only when needed.
  decodeLerc: async buf => {
    const [Lerc, wasm] = await Promise.all([import('lerc'), import('lerc/lerc-wasm.wasm?url')]);
    await Lerc.load({ locateFile: () => wasm.default });
    const px = Lerc.decode(buf);
    return { width: px.width, height: px.height, pixels: px.pixels[0] as ArrayLike<number>, mask: px.mask };
  },
});

render(<App />, document.getElementById('app')!);
