/**
 * Centralized Video Asset & Brand Fact Registry
 *
 * References existing Medicsys Pharmacy imagery directly from `../../../public/images/`
 * without duplicating repository assets, plus newly captured real website UI screenshots
 * and synthesized cinematic audio under `video/public/assets/`.
 */
import { staticFile } from 'remotion';

import doctorImg from '../../../public/images/doctor.png';
import familyImg from '../../../public/images/family-health.png';
import medicineBottleImg from '../../../public/images/medicine-bottle.png';
import tabletsSvg from '../../../public/images/products/tablets-capsules.svg';
import supplementsSvg from '../../../public/images/products/health-supplements.svg';
import devicesSvg from '../../../public/images/products/medical-devices.svg';

export const BRAND_FACTS = {
  brandName: 'Medicsys Pharmacy',
  brandUpper: 'MEDICSYS PHARMACY',
  clinicUpper: 'MEDICSYS PHARMACY & CLINIC',
  websiteDomain: 'medicsyspharmacy.in',
  websiteUrl: 'https://medicsyspharmacy.in',
  tagline: 'Healthcare, Reimagined.',
  launchDay: '21',
  launchMonthYear: 'DECEMBER 2026',
  launchDateFull: '21 DECEMBER 2026',
  locationShort: 'Satanpur, Samastipur, Bihar',
  locationUpper: 'SATANPUR, SAMASTIPUR, BIHAR',
  launchScope: 'WEBSITE + STORE + CLINIC',
};

export const EXISTING_BRAND_ASSETS = {
  doctorImg,
  familyImg,
  medicineBottleImg,
  tabletsSvg,
  supplementsSvg,
  devicesSvg,
};

export const CAPTURED_SCREENS = {
  desktopHero: staticFile('assets/screens/desktop_home_hero.png'),
  desktopServices: staticFile('assets/screens/desktop_home_services.png'),
  desktopProducts: staticFile('assets/screens/desktop_products.png'),
  mobileHero: staticFile('assets/screens/mobile_home_hero.png'),
  mobilePopular: staticFile('assets/screens/mobile_home_popular.png'),
};

export const VIDEO_AUDIO = {
  launchScore: staticFile('assets/audio/launch_score.wav'),
};
