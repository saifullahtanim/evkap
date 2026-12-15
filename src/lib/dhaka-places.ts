export type DhakaRidePlaceOption = {
  id: string;
  areaName: string;
  label: string;
  query: string;
};

function createPlace(areaName: string, id: string, label: string, query: string): DhakaRidePlaceOption {
  return { id, areaName, label, query };
}

const bashundharaBlocks = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "P", "Q"];
const niketanBlocks = ["A", "B", "C", "D", "E", "F", "G", "H"];
const niketanRoads = ["1", "10", "10/1", "10/2", "11", "12", "13", "14/1"];

export const DHAKA_RIDE_PLACES: DhakaRidePlaceOption[] = [
  createPlace("Bashundhara R/A", "bashundhara-main-road", "Main Rd", "Bashundhara Main Road"),
  createPlace("Bashundhara R/A", "bashundhara-300-feet", "300 Feet Expressway", "300 Feet Road"),
  createPlace("Bashundhara R/A", "bashundhara-progoti-sarani", "Progoti Sarani", "Progoti Sarani"),
  ...bashundharaBlocks.map((block) => createPlace(
    "Bashundhara R/A",
    `bashundhara-block-${block.toLowerCase()}`,
    `Block ${block}`,
    `Block ${block} Bashundhara R/A`,
  )),
  createPlace("Bashundhara R/A", "bashundhara-i-road-10", "Block I · Rd 10", "Block I Road 10 Bashundhara"),
  createPlace("Bashundhara R/A", "bashundhara-k-road-7", "Block K · Rd 7", "Block K Road 7 Bashundhara"),
  createPlace("Bashundhara R/A", "bashundhara-m-road-31a", "Block M · Rd 31/A", "Block M Road 31 A Bashundhara"),
  createPlace("Bashundhara R/A", "bashundhara-road-32", "Road 32", "Road 32 Bashundhara R/A"),
  createPlace("Bashundhara R/A", "evercare-hospital", "Evercare Hospital", "Evercare Hospital Dhaka"),
  createPlace("Bashundhara R/A", "north-south-university", "NSU", "North South University Dhaka"),
  createPlace("Bashundhara R/A", "independent-university", "IUB", "Independent University Bangladesh"),
  createPlace("Bashundhara R/A", "grameenphone-house", "GP House", "Grameenphone Head Office Dhaka"),
  createPlace("Bashundhara R/A", "international-school-dhaka", "ISD", "International School Dhaka"),
  createPlace("Bashundhara R/A", "hurdco-school", "HURDCO School", "HURDCO International School Dhaka"),
  createPlace("Bashundhara R/A", "jamuna-future-park", "Jamuna Future Park", "Jamuna Future Park Dhaka"),
  createPlace("Bashundhara R/A", "islamic-research-center", "Islamic Research Center", "Islamic Research Center Bangladesh"),

  createPlace("Dhaka University", "du-fuller-road", "Fuller Rd", "Fuller Road Dhaka University"),
  createPlace("Dhaka University", "du-nilkhet-road", "Nilkhet Rd", "Nilkhet Road Dhaka"),
  createPlace("Dhaka University", "du-shahid-minar-road", "Shahid Minar Rd", "Shahid Minar Road Dhaka University"),
  createPlace("Dhaka University", "du-tsc", "TSC", "TSC"),
  createPlace("Dhaka University", "du-curzon-hall", "Curzon Hall", "Curzon Hall"),
  createPlace("Dhaka University", "du-central-library", "Central Library", "Dhaka University Central Library"),
  createPlace("Dhaka University", "du-kola-bhaban", "Kola Bhaban", "Arts Building University of Dhaka"),
  createPlace("Dhaka University", "du-shaheed-minar", "Shaheed Minar", "Shaheed Minar Dhaka University"),
  createPlace("Dhaka University", "du-vc-square", "VC Square", "VC Square Dhaka University"),
  createPlace("Dhaka University", "du-vc-residence", "VC Residence", "Vice Chancellor Residence Dhaka University"),
  createPlace("Dhaka University", "du-fbs", "FBS", "Faculty of Business Studies Dhaka University"),
  createPlace("Dhaka University", "du-salimullah-hall", "Salimullah Hall", "Salimullah Muslim Hall"),
  createPlace("Dhaka University", "du-jagannath-hall", "Jagannath Hall", "Jagannath Hall Dhaka University"),
  createPlace("Dhaka University", "du-shahidullah-hall", "Shahidullah Hall", "Dr Muhammad Shahidullah Hall"),
  createPlace("Dhaka University", "du-fazlul-huq-hall", "Fazlul Huq Hall", "Fazlul Huq Muslim Hall"),
  createPlace("Dhaka University", "du-zahurul-huq-hall", "Zahurul Huq Hall", "Shahid Sergeant Zahurul Huq Hall"),
  createPlace("Dhaka University", "du-ruqayyah-hall", "Ruqayyah Hall", "Ruqayyah Hall Dhaka University"),
  createPlace("Dhaka University", "du-mohsin-hall", "Mohsin Hall", "Haji Muhammad Mohsin Hall"),
  createPlace("Dhaka University", "du-shamsun-nahar-hall", "Shamsun Nahar Hall", "Shamsun Nahar Hall Dhaka University"),
  createPlace("Dhaka University", "du-bijoy-ekattor-hall", "Bijoy Ekattor Hall", "Bijoy Ekattor Hall Dhaka University"),
  createPlace("Dhaka University", "du-amar-ekushey-hall", "Amar Ekushey Hall", "Amar Ekushey Hall Dhaka University"),
  createPlace("Dhaka University", "du-sufia-kamal-hall", "Sufia Kamal Hall", "Kabi Sufia Kamal Hall"),
  createPlace("Dhaka University", "du-iba-hostel", "IBA Hostel", "IBA Hostel Dhaka University"),
  createPlace("Dhaka University", "du-qudrat-khuda-hostel", "Qudrat-e-Khuda Hostel", "Dr Qudrat E Khuda Hostel Dhaka University"),

  ...niketanBlocks.map((block) => createPlace(
    "Niketan",
    `niketan-block-${block.toLowerCase()}`,
    `Block ${block}`,
    `Block ${block} Niketan Dhaka`,
  )),
  ...[1, 2, 3, 4].map((gate) => createPlace(
    "Niketan",
    `niketan-gate-${gate}`,
    `Gate ${gate}`,
    `Niketan Gate ${gate}`,
  )),
  createPlace("Niketan", "niketan-main-road", "Main Rd", "Niketan Main Road"),
  ...niketanRoads.map((road) => createPlace(
    "Niketan",
    `niketan-road-${road.replace("/", "-")}`,
    `Road ${road}`,
    `Niketan Road ${road}`,
  )),
  createPlace("Niketan", "niketan-central-mosque", "Central Mosque", "Niketan Central Mosque"),
  createPlace("Niketan", "niketan-lake-park", "Lake & Park", "Niketan Lake Park"),
  createPlace("Niketan", "niketan-market", "Niketan Market", "Niketan Market Dhaka"),
  createPlace("Niketan", "hatirjheel-connection", "Hatirjheel Gate", "Hatirjheel Niketan Gate"),
  createPlace("Niketan", "gulshan-1-connection", "Gulshan-1 Connector", "Gulshan 1 Niketan Gate"),
  createPlace("Niketan", "mohakhali-connection", "Mohakhali Connector", "Mohakhali Niketan Gate"),
];

export function getDhakaRidePlace(id: string) {
  return DHAKA_RIDE_PLACES.find((place) => place.id === id) ?? null;
}
