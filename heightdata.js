// Average height (cm) of men and women aged 18-25.
// Source: NCD Risk Factor Collaboration (NCD-RisC), 2022 analysis, compiled by Disabled World.
// Columns: country, continent, men cm, women cm
const HEIGHT_DATA = [
['Afghanistan','AS',168,155],['Albania','EU',174,162],['Algeria','AF',174,162],['American Samoa','OC',177,167],
['Andorra','EU',178,165],['Antigua and Barbuda','NA',178,165],['Argentina','SA',174,161],['Australia','OC',179,165],
['Austria','EU',178,166],['Bahamas','NA',174,163],['Bangladesh','AS',165,152],['Belarus','EU',178,166],
['Belgium','EU',179,164],['Belize','NA',170,158],['Bermuda','NA',179,166],['Bolivia','SA',168,155],
['Bosnia and Herzegovina','EU',182,167],['Brazil','SA',175,162],['Bulgaria','EU',173,164],['Burundi','AF',167,155],
['Cambodia','AS',165,154],['Cameroon','AF',171,160],['Canada','NA',178,165],['Cape Verde','AF',175,162],
['Chad','AF',171,162],['Chile','SA',173,159],['China','AS',175,163],['Colombia','SA',171,158],
['Congo DR','AF',168,156],['Cook Islands','OC',178,167],['Costa Rica','NA',174,160],['Croatia','EU',181,167],
['Cuba','NA',173,160],['Czechia','EU',181,168],['Denmark','EU',182,169],['Dominica','NA',180,167],
['East Timor','AS',159,152],['Ecuador','SA',167,155],['Egypt','AF',173,160],['El Salvador','NA',170,156],
['Eritrea','AF',170,157],['Estonia','EU',182,168],['Ethiopia','AF',168,157],['Finland','EU',180,166],
['France','EU',178,164],['French Polynesia','OC',178,166],['Georgia','AS',175,163],['Germany','EU',180,166],
['Ghana','AF',169,159],['Greece','EU',179,165],['Grenada','NA',178,165],['Guatemala','NA',164,151],
['Haiti','NA',172,160],['Hong Kong','AS',174,160],['Hungary','EU',176,162],['Iceland','EU',181,168],
['India','AS',166,155],['Indonesia','AS',166,154],['Iran','AS',175,161],['Ireland','EU',179,164],
['Israel','AS',176,162],['Italy','EU',174,161],['Ivory Coast','AF',168,158],['Jamaica','NA',176,164],
['Japan','AS',172,158],['Kazakhstan','AS',174,161],['Kiribati','OC',170,161],['Laos','AS',162,153],
['Latvia','EU',180,168],['Lebanon','AS',178,163],['Lithuania','EU',180,167],['Luxembourg','EU',178,165],
['Madagascar','AF',165,153],['Malaysia','AS',168,157],['Maldives','AS',168,154],['Mexico','NA',170,157],
['Micronesia','OC',169,159],['Montenegro','EU',183,170],['Morocco','AF',175,161],['Myanmar','AS',166,154],
['Nauru','OC',169,158],['Nepal','AS',164,152],['Netherlands','EU',184,170],['New Zealand','OC',178,165],
['Nigeria','AF',170,158],['Niue','OC',177,167],['North Korea','AS',174,161],['Norway','EU',180,166],
['Pakistan','AS',167,154],['Palestine','AS',174,161],['Paraguay','SA',173,159],['Philippines','AS',165,154],
['Poland','EU',180,165],['Portugal','EU',174,161],['Puerto Rico','NA',179,163],['Romania','EU',177,164],
['Russia','EU',176,164],['Samoa','OC',173,163],['Saudi Arabia','AS',170,158],['Senegal','AF',175,164],
['Serbia','EU',180,168],['Singapore','AS',173,161],['Slovakia','EU',181,167],['Slovenia','EU',181,167],
['Somalia','AF',170,159],['South Africa','AF',169,158],['South Korea','AS',175,163],['Spain','EU',176,162],
['Sri Lanka','AS',167,155],['St. Kitts and Nevis','NA',173,163],['Sudan','AF',171,160],['Sweden','EU',180,167],
['Switzerland','EU',179,164],['Taiwan','AS',173,160],['Thailand','AS',171,159],['Tokelau','OC',176,166],
['Tonga','OC',175,166],['Turkey','AS',176,161],['Tuvalu','OC',171,163],['Ukraine','EU',180,166],
['United Arab Emirates','AS',173,160],['United Kingdom','EU',178,164],['United States','NA',177,163],
['Uruguay','SA',174,161],['Venezuela','SA',173,160],['Vietnam','AS',168,158],['Yemen','AS',163,154],['Zimbabwe','AF',170,160]
];
const CONTINENTS = { AF: 'Africa', AS: 'Asia', EU: 'Europe', NA: 'North America', SA: 'South America', OC: 'Oceania' };