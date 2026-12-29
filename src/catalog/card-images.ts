/**
 * Issuer-published card images, referenced by URL on the issuer's own servers.
 *
 * These images are the property of their respective issuers and are used here, at the project owner's
 * direction, only to identify each product. Nothing is copied into this repository: the browser loads each
 * image from the issuer at view time, and the app falls back to its own illustration if one fails to load.
 * Set CARD_IMAGES=off to disable issuer images entirely. URLs were verified on 2026-11-15 and will drift
 * as issuers reorganize their sites (Wells Fargo paths are versioned and the most likely to break).
 */
import { DATA_IMAGES } from "./builtin";

const CHASE = "https://creditcards.chase.com/content/dam/jpmc-marketplace/card-art";
const AMEX = "https://icm.aexp-static.com/Internet/Acquisition/US_en/AppContent/OneSite/category/cardarts";
const CAPONE = "https://ecm.capitalone.com/WCM/card/products";
const CITI = "https://aemapi.citi.com/content/dam/cfs/uspb/usmkt/cards/en/static/images";
const WF = "https://creditcards.wellsfargo.com/W-Card-MarketPlace/v10-21-26/images/Products";
const citi = (slug: string) => `${CITI}/${slug}/${slug}_306x192.webp`;

const IMAGES: Record<string, string> = {
  "chase-sapphire-preferred": `${CHASE}/sapphire-preferredcard2026.png`,
  "chase-sapphire-reserve": `${CHASE}/sapphire_reserve_card_Halo.png`,
  "chase-freedom-unlimited": `${CHASE}/freedom_unlimited_card_alt.png`,
  "chase-freedom-flex": `${CHASE}/freedom_flex_card.png`,
  "amazon-prime-visa": `${CHASE}/prime-visa.png`,
  "amex-gold": `${AMEX}/gold-card.png`,
  "amex-platinum": `${AMEX}/platinum-card.png`,
  "amex-blue-cash-preferred": `${AMEX}/blue-cash-preferred.png`,
  "amex-blue-cash-everyday": `${AMEX}/blue-cash-everyday.png`,
  "amex-delta-gold": `${AMEX}/gold-delta-skymiles.png`,
  "capital-one-venture-x": `${CAPONE}/venture-x-card-art/mobile.png`,
  "capital-one-venture": `${CAPONE}/venture_cardart_prim_323x203-1/mobile.png`,
  "capital-one-savor": `${CAPONE}/new-savor-card-art/mobile.png`,
  "capital-one-quicksilver": `${CAPONE}/quicksilver_cardart.png`,
  "citi-double-cash": citi("citi-double-cash-credit-card"),
  "citi-custom-cash": citi("citi-custom-cash-credit-card"),
  "citi-strata-premier": citi("citi-strata-premier-credit-card"),
  "citi-costco-anywhere": citi("citi-costco-anywhere-visa-credit-card"),
  "citi-aadvantage-platinum-select": citi("citi-aadvantage-platinum-elite-credit-card"),
  "chase-world-of-hyatt": `${CHASE}/world_of_hyatt_card.png`,
  "boa-atmos-ascent": "https://www.bankofamerica.com/content/images/ContextualSiteGraphics/CreditCardArt/en_US/Approved_PCM/1bbt_sigcm_v_atmos_ascent_250.png",
  "wells-fargo-active-cash": `${WF}/ActiveCash/WF_ActiveCash_VS_Collateral_Front_RGB.png`,
  "wells-fargo-autograph": `${WF}/Autograph/Autograph-No-Fee-Card-RGB_d.png`,
  "discover-it-cash-back": "https://ecm.capitalone.com/WCM/dfs-card/products/cardart-0introapr-cashit.png",
  "boa-customized-cash": "https://www.bankofamerica.com/content/images/ContextualSiteGraphics/CreditCardArt/en_US/Approved_PCM/8azc_cshcm_v_250x158.png",
};

export const cardImagesEnabled = () => process.env.CARD_IMAGES !== "off";
export const cardImageUrl = (cardId: string | null | undefined): string | null => (cardId && cardImagesEnabled() ? IMAGES[cardId] ?? DATA_IMAGES[cardId] ?? null : null);
export const CARD_IMAGE_IDS = Object.keys(IMAGES);
