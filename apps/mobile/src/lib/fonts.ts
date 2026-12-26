import { BricolageGrotesque_700Bold } from '@expo-google-fonts/bricolage-grotesque/700Bold';
import { BricolageGrotesque_800ExtraBold } from '@expo-google-fonts/bricolage-grotesque/800ExtraBold';
import { IBMPlexMono_500Medium } from '@expo-google-fonts/ibm-plex-mono/500Medium';
import { IBMPlexSans_400Regular } from '@expo-google-fonts/ibm-plex-sans/400Regular';
import { IBMPlexSans_500Medium } from '@expo-google-fonts/ibm-plex-sans/500Medium';
import { IBMPlexSans_600SemiBold } from '@expo-google-fonts/ibm-plex-sans/600SemiBold';

/** Bundled with the app (no font requests at runtime). Keys are the fontFamily names in theme.ts. */
export const FONTS = {
  'Bricolage-Bold': BricolageGrotesque_700Bold,
  'Bricolage-ExtraBold': BricolageGrotesque_800ExtraBold,
  'Plex-Regular': IBMPlexSans_400Regular,
  'Plex-Medium': IBMPlexSans_500Medium,
  'Plex-SemiBold': IBMPlexSans_600SemiBold,
  'PlexMono-Medium': IBMPlexMono_500Medium,
};
