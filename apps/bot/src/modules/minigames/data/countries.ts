export interface GeoSpot {
  country: string;
  iso: string;
  aliases: string[];
  city: string;
  region: string;
  lat: number;
  lon: number;
  wikipediaSlug: string;
  clue: string;
}

export const GEO_SPOTS: GeoSpot[] = [
  { country: "France", iso: "fr", aliases: ["fr", "republic of france"], city: "Paris", region: "Western Europe", lat: 48.8584, lon: 2.2945, wikipediaSlug: "Arc_de_Triomphe", clue: "Haussmann boulevards & tricolor street signs" },
  { country: "Japan", iso: "jp", aliases: ["jp", "nippon"], city: "Tokyo", region: "East Asia", lat: 35.6595, lon: 139.7006, wikipediaSlug: "Shibuya_Crossing", clue: "Left-hand traffic, kanji shopfronts & yellow tactile paving" },
  { country: "Italy", iso: "it", aliases: ["it", "italia"], city: "Rome", region: "Southern Europe", lat: 41.8902, lon: 12.4922, wikipediaSlug: "Colosseum", clue: "Cobblestone piazzas & ancient ruins" },
  { country: "United Kingdom", iso: "gb", aliases: ["uk", "england", "britain", "great britain", "gb"], city: "London", region: "Northern Europe", lat: 51.5007, lon: -0.1246, wikipediaSlug: "Big_Ben", clue: "Double-decker buses & yellow rear license plates" },
  { country: "United States", iso: "us", aliases: ["usa", "us", "america", "united states of america"], city: "New York", region: "North America", lat: 40.758, lon: -73.9855, wikipediaSlug: "Times_Square", clue: "Yellow center lines & speed limit signs in MPH" },
  { country: "Brazil", iso: "br", aliases: ["br", "brasil"], city: "Rio de Janeiro", region: "South America", lat: -22.9519, lon: -43.2105, wikipediaSlug: "Christ_the_Redeemer_(statue)", clue: "Portuguese signage & tropical Atlantic coastline" },
  { country: "Spain", iso: "es", aliases: ["es", "espana"], city: "Barcelona", region: "Southern Europe", lat: 41.4036, lon: 2.1744, wikipediaSlug: "Sagrada_Fam%C3%ADlia", clue: "Catalan / Spanish street avenues" },
  { country: "Germany", iso: "de", aliases: ["de", "deutschland"], city: "Berlin", region: "Central Europe", lat: 52.5163, lon: 13.3777, wikipediaSlug: "Brandenburg_Gate", clue: "Neoclassical pillars & German street markers" },
  { country: "Netherlands", iso: "nl", aliases: ["nl", "holland"], city: "Amsterdam", region: "Western Europe", lat: 52.4731, lon: 4.8166, wikipediaSlug: "Zaanse_Schans", clue: "Flat bicycle paths, canals & windmills" },
  { country: "Denmark", iso: "dk", aliases: ["dk"], city: "Copenhagen", region: "Scandinavia", lat: 55.6797, lon: 12.5906, wikipediaSlug: "Nyhavn", clue: "Colorful Nordic harbor townhouses" },
  { country: "Greece", iso: "gr", aliases: ["gr", "hellas"], city: "Santorini", region: "Southern Europe", lat: 36.4618, lon: 25.3753, wikipediaSlug: "Oia,_Greece", clue: "Whitewashed Cycladic cliffside buildings & Aegean blue" },
  { country: "Turkey", iso: "tr", aliases: ["tr", "turkiye"], city: "Istanbul", region: "Eurasia", lat: 41.0086, lon: 28.9802, wikipediaSlug: "Hagia_Sophia", clue: "Bosphorus skyline with Ottoman domes & minarets" },
  { country: "Egypt", iso: "eg", aliases: ["eg"], city: "Giza", region: "North Africa", lat: 29.9792, lon: 31.1342, wikipediaSlug: "Great_Pyramid_of_Giza", clue: "Saharan limestone desert monuments" },
  { country: "Morocco", iso: "ma", aliases: ["ma"], city: "Chefchaouen", region: "North Africa", lat: 35.1688, lon: -5.2636, wikipediaSlug: "Chefchaouen", clue: "Cobalt-blue alleyways in the Rif Mountains" },
  { country: "South Africa", iso: "za", aliases: ["za", "rsa"], city: "Cape Town", region: "Southern Africa", lat: -33.9628, lon: 18.4098, wikipediaSlug: "Table_Mountain", clue: "Flat-topped coastal mountain overlooking two oceans" },
  { country: "India", iso: "in", aliases: ["in", "bharat"], city: "Agra", region: "South Asia", lat: 27.1751, lon: 78.0421, wikipediaSlug: "Taj_Mahal", clue: "White marble Mughal dome on the Yamuna river" },
  { country: "United Arab Emirates", iso: "ae", aliases: ["uae", "ae", "dubai"], city: "Dubai", region: "Middle East", lat: 25.1972, lon: 55.2744, wikipediaSlug: "Burj_Khalifa", clue: "Record-breaking desert glass skyscrapers" },
  { country: "Jordan", iso: "jo", aliases: ["jo"], city: "Ma'an", region: "Middle East", lat: 30.3285, lon: 35.4444, wikipediaSlug: "Petra", clue: "Rose-red rock-cut ancient canyon facade" },
  { country: "Australia", iso: "au", aliases: ["au", "oz"], city: "Sydney", region: "Oceania", lat: -33.8568, lon: 151.2153, wikipediaSlug: "Sydney_Opera_House", clue: "White sail-shaped harbor performing arts landmark" },
  { country: "Peru", iso: "pe", aliases: ["pe"], city: "Cusco", region: "South America", lat: -13.1631, lon: -72.545, wikipediaSlug: "Machu_Picchu", clue: "High-altitude Incan stone terraces in the Andes" },
  { country: "Mexico", iso: "mx", aliases: ["mx"], city: "Yucatán", region: "North America", lat: 20.6843, lon: -88.5678, wikipediaSlug: "Chichen_Itza", clue: "Stepped Mayan limestone temple" },
  { country: "Canada", iso: "ca", aliases: ["ca"], city: "Banff", region: "North America", lat: 51.4254, lon: -116.1773, wikipediaSlug: "Lake_Louise_(Alberta)", clue: "Turquoise glacial Rocky Mountain lake" },
  { country: "South Korea", iso: "kr", aliases: ["kr", "korea"], city: "Seoul", region: "East Asia", lat: 37.5796, lon: 126.977, wikipediaSlug: "Gyeongbokgung", clue: "Joseon wooden palace gates beneath mountain skyline" },
  { country: "Singapore", iso: "sg", aliases: ["sg"], city: "Singapore", region: "Southeast Asia", lat: 1.2834, lon: 103.8607, wikipediaSlug: "Marina_Bay_Sands", clue: "Futuristic waterfront supertrees & triple towers" },
  { country: "Thailand", iso: "th", aliases: ["th"], city: "Bangkok", region: "Southeast Asia", lat: 13.7437, lon: 100.4889, wikipediaSlug: "Wat_Arun", clue: "Ornate porcelain riverside spire" },
  { country: "Cambodia", iso: "kh", aliases: ["kh"], city: "Siem Reap", region: "Southeast Asia", lat: 13.4125, lon: 103.867, wikipediaSlug: "Angkor_Wat", clue: "Ancient moat-ringed Khmer temple towers" },
  { country: "Iceland", iso: "is", aliases: ["is"], city: "Reykjavik", region: "North Atlantic", lat: 64.1417, lon: -21.9266, wikipediaSlug: "Hallgr%C3%ADmskirkja", clue: "Basalt-inspired concrete church tower & Nordic streets" },
  { country: "Switzerland", iso: "ch", aliases: ["ch", "suisse"], city: "Zermatt", region: "Central Europe", lat: 45.9766, lon: 7.6585, wikipediaSlug: "Matterhorn", clue: "Pyramidal Alpine peak above wooden chalets" },
  { country: "Portugal", iso: "pt", aliases: ["pt"], city: "Lisbon", region: "Southern Europe", lat: 38.6916, lon: -9.216, wikipediaSlug: "Bel%C3%A9m_Tower", clue: "Limestone riverside fortress on the Tagus" },
  { country: "Argentina", iso: "ar", aliases: ["ar"], city: "Buenos Aires", region: "South America", lat: -34.6037, lon: -58.3816, wikipediaSlug: "Obelisco_de_Buenos_Aires", clue: "Wide avenue obelisk with Spanish signage" },
  { country: "China", iso: "cn", aliases: ["cn", "prc"], city: "Beijing", region: "East Asia", lat: 40.4319, lon: 116.5704, wikipediaSlug: "Great_Wall_of_China", clue: "Snaking mountain stone fortification" },
  { country: "Norway", iso: "no", aliases: ["no"], city: "Bergen", region: "Scandinavia", lat: 60.3971, lon: 5.3245, wikipediaSlug: "Bryggen", clue: "Hanseatic wooden wharf buildings & fjords" },
  { country: "Austria", iso: "at", aliases: ["at"], city: "Vienna", region: "Central Europe", lat: 48.2085, lon: 16.3731, wikipediaSlug: "Sch%C3%B6nbrunn_Palace", clue: "Imperial yellow baroque palace grounds" },
  { country: "Czech Republic", iso: "cz", aliases: ["cz", "czechia"], city: "Prague", region: "Central Europe", lat: 50.0865, lon: 14.4114, wikipediaSlug: "Charles_Bridge", clue: "Gothic sandstone bridge with baroque statues" },
  { country: "Malaysia", iso: "my", aliases: ["my"], city: "Kuala Lumpur", region: "Southeast Asia", lat: 3.1579, lon: 101.7116, wikipediaSlug: "Petronas_Towers", clue: "Twin skybridge steel towers" },
  { country: "Chile", iso: "cl", aliases: ["cl"], city: "Easter Island", region: "South America", lat: -27.1259, lon: -109.277, wikipediaSlug: "Moai", clue: "Volcanic monolithic statues on Pacific grasslands" },
  { country: "Kenya", iso: "ke", aliases: ["ke"], city: "Nairobi", region: "East Africa", lat: -1.491, lon: 35.1439, wikipediaSlug: "Maasai_Mara", clue: "Acacia savanna plains in the Rift Valley" },
  { country: "New Zealand", iso: "nz", aliases: ["nz"], city: "Queenstown", region: "Oceania", lat: -44.6414, lon: 167.8974, wikipediaSlug: "Milford_Sound", clue: "Dramatic sheer fjord cliffs & waterfalls" },
];

export const EXTRA_FLAGS: Array<{ country: string; iso: string; aliases: string[] }> = [
  { country: "Sweden", iso: "se", aliases: ["se"] },
  { country: "Belgium", iso: "be", aliases: ["be"] },
  { country: "Croatia", iso: "hr", aliases: ["hr", "hrvatska"] },
  { country: "Poland", iso: "pl", aliases: ["pl", "polska"] },
  { country: "Colombia", iso: "co", aliases: ["co"] },
  { country: "Uruguay", iso: "uy", aliases: ["uy"] },
  { country: "Nigeria", iso: "ng", aliases: ["ng"] },
  { country: "Ireland", iso: "ie", aliases: ["ie", "eire"] },
  { country: "Vietnam", iso: "vn", aliases: ["vn", "viet nam"] },
  { country: "Indonesia", iso: "id", aliases: ["id"] },
  { country: "Philippines", iso: "ph", aliases: ["ph"] },
  { country: "Pakistan", iso: "pk", aliases: ["pk"] },
];

/** Downloads a genuine `.jpg/.png` photo for a GeoGuessr location from Wikipedia (avoids SVG logos). */
export async function fetchGeoPhoto(spot: GeoSpot): Promise<{ buffer: Buffer; filename: string } | null> {
  const ua = { "User-Agent": "TurtleFCBot/1.0 (https://github.com/pavitrmakhija/turtle-fc-bot)" };
  try {
    const mediaRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/media-list/${spot.wikipediaSlug}`, {
      headers: ua,
      signal: AbortSignal.timeout(5000),
    });
    let imgUrl: string | undefined;
    if (mediaRes.ok) {
      const mj = (await mediaRes.json()) as {
        items?: Array<{ type?: string; srcset?: Array<{ src?: string }> }>;
      };
      const photo = mj.items?.find(
        (it) =>
          it.type === "image" &&
          it.srcset?.some((s) => s.src && /\.(jpe?g)$/i.test(s.src)),
      );
      const rawSrc = photo?.srcset?.[photo.srcset.length - 1]?.src ?? photo?.srcset?.[0]?.src;
      if (rawSrc) imgUrl = rawSrc.startsWith("//") ? `https:${rawSrc}` : rawSrc;
    }

    if (!imgUrl) {
      const sumRes = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${spot.wikipediaSlug}`, {
        headers: ua,
        signal: AbortSignal.timeout(5000),
      });
      if (sumRes.ok) {
        const sj = (await sumRes.json()) as { thumbnail?: { source?: string } };
        if (sj.thumbnail?.source && !/\.svg/i.test(sj.thumbnail.source)) {
          imgUrl = sj.thumbnail.source;
        }
      }
    }

    if (!imgUrl) return null;
    const bin = await fetch(imgUrl, { headers: ua, signal: AbortSignal.timeout(6000) });
    if (!bin.ok) return null;
    const buf = Buffer.from(await bin.arrayBuffer());
    return { buffer: buf, filename: `${spot.iso}_geo.jpg` };
  } catch {
    return null;
  }
}
