/**
 * Discord Application Emojis uploaded from countriesandclub PNG assets.
 * Maps Season 01 club and nationality strings to custom <:name:id> badge/flag emojis.
 */

import { getNationFlag } from "./season01-meta.js";

export const CLUB_EMOJIS: Record<string, string> = {
  "AC Milan": "<:cl_milano_fc:1587930606401233021>",
  "AS Roma": "<:cl_as_roma:1587930612835164271>",
  "Al Nassr": "<:cl_al_nassr:1587930616991719658>",
  "Arsenal": "<:cl_arsenal:1587930620967915540>",
  "Aston Villa": "<:cl_aston_villa:1587930624256245852>",
  "Atalanta": "<:cl_bergamo_calcio:1587930626974154958>",
  "Athletic Club": "<:cl_athletic_club:1587930630405099661>",
  "Atlético Madrid": "<:cl_atletico_de_madrid:1587930633613746269>",
  "Barcelona": "<:cl_fc_barcelona:1587930636696690728>",
  "Bayern Munich": "<:cl_fc_bayern_munchen:1587930640073101393>",
  "Boca Juniors": "<:cl_boca_juniors:1587930643470221442>",
  "Bologna": "<:cl_bologna_fc:1587930646213300386>",
  "Borussia Dortmund": "<:cl_borussia_dortmund:1587930649522741359>",
  "Botafogo": "<:cl_botafogo:1587930652106563638>",
  "Bournemouth": "<:cl_afc_bournemouth:1587930655592026283>",
  "Brentford": "<:cl_brentford:1587930658855198914>",
  "Celta Vigo": "<:cl_real_club_celta_de_vigo:1587930666191032434>",
  "Chelsea": "<:cl_chelsea:1587930669793939456>",
  "Crystal Palace": "<:cl_crystal_palace:1587930672994058300>",
  "Dortmund": "<:cl_borussia_dortmund:1587930649522741359>",
  "Eintracht Frankfurt": "<:cl_eintracht_frankfurt:1587930677163069461>",
  "FC Porto": "<:cl_fc_porto:1587930680615112816>",
  "Fiorentina": "<:cl_acf_fiorentina:1587930683656118482>",
  "Icons": "<:cl_icon:1587930690786435192>",
  "Inter Miami": "<:cl_inter_miami_cf:1587930694024171570>",
  "Inter Milan": "<:cl_lombardia_fc:1587930696985612390>",
  "Juventus": "<:cl_juventus_fc:1587930700370284544>",
  "LAFC": "<:cl_lafc:1587930703377731862>",
  "Lazio": "<:cl_ss_lazio:1587930706619924740>",
  "Liverpool": "<:cl_liverpool:1587930709522251912>",
  "Mainz 05": "<:cl_1_fsv_mainz_05:1587930713712361534>",
  "Man City": "<:cl_manchester_city:1587930717034254496>",
  "Man United": "<:cl_manchester_united:1587930720012214305>",
  "Manchester City": "<:cl_manchester_city:1587930717034254496>",
  "Marseille": "<:cl_olympique_de_marseille:1587930723497803827>",
  "Napoli": "<:cl_ssc_napoli:1587930729851920569>",
  "Newcastle United": "<:cl_newcastle_united:1587930733245108254>",
  "PSG": "<:cl_paris_saint_germain:1587930736348889089>",
  "RB Leipzig": "<:cl_rb_leipzig:1587930739599741019>",
  "Real Madrid": "<:cl_real_madrid:1587930742975893656>",
  "Real Sociedad": "<:cl_real_sociedad:1587930747287638076>",
  "Tottenham Hotspur": "<:cl_tottenham_hotspur:1587930751079547000>",
  "Tottenham": "<:cl_tottenham_hotspur:1587930751079547000>",
  "Valencia": "<:cl_valencia_cf:1587930755479372008>",
  "VfB Stuttgart": "<:cl_vfb_stuttgart:1587930758851592418>",
  "Villarreal": "<:cl_villarreal_cf:1587930761984475306>",
  "Werder Bremen": "<:cl_sv_werder_bremen:1587930764933337098>",
  "West Ham United": "<:cl_west_ham_united:1587930767860826284>",
  "Wolverhampton": "<:cl_wolverhampton_wanderers:1587930771342106785>",
};

export const COUNTRY_EMOJIS: Record<string, string> = {
  "Argentina": "<:fl_argentina:1587930774294892744>",
  "Belgium": "<:fl_belgium:1587930776903618883>",
  "Brazil": "<:fl_brazil:1587930780301140110>",
  "Burkina Faso": "<:fl_burkina_faso:1587930783451185323>",
  "Cameroon": "<:fl_cameroon:1587930786877931683>",
  "Colombia": "<:fl_colombia:1587930790488965250>",
  "Croatia": "<:fl_croatia:1587930794314440828>",
  "Denmark": "<:fl_denmark:1587930798059954388>",
  "Ecuador": "<:fl_ecuador:1587930801440555098>",
  "Egypt": "<:fl_egypt:1587930804321910984>",
  "England": "<:fl_england:1587930807312453804>",
  "France": "<:fl_france:1587930810772623482>",
  "Georgia": "<:fl_georgia:1587930813498921064>",
  "Germany": "<:fl_germany:1587930816690913331>",
  "Ghana": "<:fl_ghana:1587930820075851971>",
  "Guinea": "<:fl_guinea:1587930823372443711>",
  "Hungary": "<:fl_hungary:1587930826899849247>",
  "Italy": "<:fl_italy:1587930830096039966>",
  "Japan": "<:fl_japan:1587930836785958954>",
  "Kosovo": "<:fl_kosovo:1587930840288198686>",
  "Morocco": "<:fl_morocco:1587930843232346256>",
  "Netherlands": "<:fl_netherlands:1587930846843768994>",
  "Nigeria": "<:fl_nigeria:1587930853596725288>",
  "Norway": "<:fl_norway:1587930856712970391>",
  "Portugal": "<:fl_portugal:1587930859787526200>",
  "Scotland": "<:fl_scotland:1587930863004426301>",
  "Serbia": "<:fl_serbia:1587930865973858356>",
  "Slovakia": "<:nat_slovakia:1587956054757613686>",
  "South Korea": "<:fl_south_korea:1587930869262454916>",
  "Spain": "<:fl_spain:1587930872881872996>",
  "Sweden": "<:fl_sweden:1587930876019343562>",
  "Switzerland": "<:fl_switzerland:1587930879676645557>",
  "Turkey": "<:fl_turkiye:1587930884462354522>",
  "USA": "<:fl_united_states:1587930887406887006>",
  "Ukraine": "<:fl_ukraine:1587930890523386068>",
  "Wales": "<:fl_wales:1587930894524751895>",
};

/** Returns the custom Discord club crest emoji (falls back to club text if unmapped). */
export function getClubBadge(club: string): string {
  return CLUB_EMOJIS[club] ?? club;
}

/** Returns the custom Discord country flag emoji (falls back to Unicode flag if unmapped, e.g. Slovakia). */
export function getCountryFlagEmoji(nation: string): string {
  return COUNTRY_EMOJIS[nation] ?? getNationFlag(nation);
}
