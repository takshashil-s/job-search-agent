/**
 * Structured signals layered on top of the embedding score.
 *
 * Embeddings capture "is this the same kind of job", but three things in a
 * leadership search are categorical, not fuzzy, and a cosine can't express
 * them:
 *
 *   - title seniority tier (Senior EM beats EM beats IC, and IC is not a match)
 *   - geography (a Senior EM role in Texas is a 0.0, not a 0.6)
 *
 * So those are computed explicitly and combined with the similarity score.
 */

// ----------------------------------------------------------------- places

/**
 * Where you are willing to work, four levels deep, following the UN M49
 * standard for the top two:
 *
 *   region (M49) → sub-region (M49) → country → city
 *
 * M49 is what the levels ARE, not a flavour of them: Europe is 150 and its
 * four children are Northern 154, Western 155, Southern 039 and Eastern 151.
 * That is why the United Kingdom and Ireland file under Northern Europe
 * beside the Nordics and the Baltics, why Canada is Americas → Northern
 * America, and why Cyprus is Western Asia rather than Southern Europe. The
 * groupings a job board would invent -- "Nordics", "British Isles", "Middle
 * East" -- survive as search words on the sub-region they belong to, so the
 * matcher still reads them out of a posting.
 *
 * There used to be a fifth level, state/province, between country and city.
 * It existed in only three countries (Canada, India, Australia), so most
 * cities skipped it and the filter showed a rung that was empty for nearly
 * every pick. Its names now sit on the country as tokens, and the old keys
 * resolve through PLACE_ALIAS.
 *
 * Held FLAT, with a parent pointer, rather than nested. A key is a key —
 * one lookup tells you its level, its parent and its whole path — and
 * changing the levels is a column in this table rather than a rewrite of
 * every reader.
 *
 * Keys are unique across all levels, so one key names one place and the
 * profile can keep a single list of picks at any mix of levels.
 *
 * Tokens are the words that identify the place in a posting's location
 * string, matched on a whole-word boundary. A level carries only the words
 * that name IT: "emea" is the continent, "nordic" the region, "ontario" the
 * country it is in, and a city its spellings.
 */
const P = (level, parent, label, tokens = [], m49 = null) =>
  ({ level, parent, label, tokens, m49 });

export const PLACES = {
  // ---------------------------------------------------------- continents
  europe: P('continent', null, 'Europe', ['europe', 'emea', 'european union'], '150'),
  asia: P('continent', null, 'Asia', ['asia', 'apac'], '142'),
  americas: P('continent', null, 'Americas', ['americas', 'north america', 'latam'], '019'),
  oceania: P('continent', null, 'Oceania', ['oceania'], '009'),
  africa: P('continent', null, 'Africa', ['africa'], '002'),

  // ------------------------------------------------------- world regions
  'northern-europe': P('region', 'europe', 'Northern Europe',
    ['northern europe', 'nordic', 'scandinavia', 'baltics'], '154'),
  'western-europe': P('region', 'europe', 'Western Europe',
    ['western europe', 'benelux', 'dach'], '155'),
  'southern-europe': P('region', 'europe', 'Southern Europe',
    ['southern europe', 'iberia'], '039'),
  'eastern-europe': P('region', 'europe', 'Eastern Europe',
    ['eastern europe', 'central europe'], '151'),
  'southern-asia': P('region', 'asia', 'Southern Asia', ['south asia', 'southern asia'], '034'),
  'western-asia': P('region', 'asia', 'Western Asia',
    ['western asia', 'middle east'], '145'),
  'northern-america': P('region', 'americas', 'Northern America', ['northern america'], '021'),
  'australia-new-zealand': P('region', 'oceania', 'Australia and New Zealand',
    ['australasia'], '053'),
  'eastern-asia': P('region', 'asia', 'Eastern Asia', ['east asia', 'eastern asia', 'greater china'], '030'),
  'south-eastern-asia': P('region', 'asia', 'South-eastern Asia',
    ['southeast asia', 'south-east asia', 'south east asia', 'sea region', 'asean'], '035'),
  'central-america': P('region', 'americas', 'Central America', ['central america'], '013'),
  'south-america': P('region', 'americas', 'South America', ['south america'], '005'),
  'northern-africa': P('region', 'africa', 'Northern Africa', ['north africa', 'northern africa'], '015'),
  'western-africa': P('region', 'africa', 'Western Africa', ['west africa', 'western africa'], '011'),
  'eastern-africa': P('region', 'africa', 'Eastern Africa', ['east africa', 'eastern africa'], '014'),
  'southern-africa': P('region', 'africa', 'Southern Africa', ['southern africa'], '018'),

  // ------------------------------------------------------------ countries
  sweden: P('country', 'northern-europe', 'Sweden', ['sweden']),
  norway: P('country', 'northern-europe', 'Norway', ['norway']),
  denmark: P('country', 'northern-europe', 'Denmark', ['denmark']),
  finland: P('country', 'northern-europe', 'Finland', ['finland']),
  iceland: P('country', 'northern-europe', 'Iceland', ['iceland']),

  uk: P('country', 'northern-europe', 'United Kingdom',
    ['united kingdom', 'uk', 'england', 'scotland', 'wales']),
  ireland: P('country', 'northern-europe', 'Ireland', ['ireland']),

  germany: P('country', 'western-europe', 'Germany', ['germany']),
  netherlands: P('country', 'western-europe', 'Netherlands', ['netherlands']),
  france: P('country', 'western-europe', 'France', ['france']),
  belgium: P('country', 'western-europe', 'Belgium', ['belgium']),
  switzerland: P('country', 'western-europe', 'Switzerland', ['switzerland']),
  austria: P('country', 'western-europe', 'Austria', ['austria']),
  luxembourg: P('country', 'western-europe', 'Luxembourg', ['luxembourg']),

  spain: P('country', 'southern-europe', 'Spain', ['spain']),
  portugal: P('country', 'southern-europe', 'Portugal', ['portugal']),
  italy: P('country', 'southern-europe', 'Italy', ['italy']),
  greece: P('country', 'southern-europe', 'Greece', ['greece']),
  croatia: P('country', 'southern-europe', 'Croatia', ['croatia']),
  serbia: P('country', 'southern-europe', 'Serbia', ['serbia']),
  malta: P('country', 'southern-europe', 'Malta', ['malta']),
  cyprus: P('country', 'western-asia', 'Cyprus', ['cyprus']),

  poland: P('country', 'eastern-europe', 'Poland', ['poland']),
  czechia: P('country', 'eastern-europe', 'Czechia', ['czech', 'czechia']),
  slovakia: P('country', 'eastern-europe', 'Slovakia', ['slovakia']),
  hungary: P('country', 'eastern-europe', 'Hungary', ['hungary']),
  romania: P('country', 'eastern-europe', 'Romania', ['romania']),
  bulgaria: P('country', 'eastern-europe', 'Bulgaria', ['bulgaria']),
  estonia: P('country', 'northern-europe', 'Estonia', ['estonia']),
  latvia: P('country', 'northern-europe', 'Latvia', ['latvia']),
  lithuania: P('country', 'northern-europe', 'Lithuania', ['lithuania']),
  ukraine: P('country', 'eastern-europe', 'Ukraine', ['ukraine']),

  // Every token is boundary-matched, which is what keeps "india" out of
  // Indianapolis. Which country is "home" (no visa penalty) comes from the
  // profile's authorized_countries, never from this table.
  //
  // States and provinces are words the COUNTRY answers to, not a level of
  // their own: "Karnataka" alone still says India, and "Toronto, Ontario"
  // is still Toronto because the city is the deeper match. Not 'national
  // capital region' for Delhi: Manila has one too, and it put a Taguig City
  // posting in India.
  india: P('country', 'southern-asia', 'India', ['india', 'bharat',
    'maharashtra', 'karnataka', 'telangana', 'tamil nadu', 'ncr', 'delhi ncr',
    'haryana', 'uttar pradesh', 'west bengal', 'gujarat', 'kerala']),
  uae: P('country', 'western-asia', 'United Arab Emirates', ['uae', 'united arab emirates']),
  canada: P('country', 'northern-america', 'Canada', ['canada',
    'ontario', 'british columbia', 'alberta', 'quebec', 'québec', 'manitoba', 'nova scotia']),
  australia: P('country', 'australia-new-zealand', 'Australia', ['australia',
    'new south wales', 'victoria, au', 'queensland']),
  'new-zealand': P('country', 'australia-new-zealand', 'New Zealand', ['new zealand']),

  usa: P('country', 'northern-america', 'United States', ['united states', 'united states of america',
    'usa', 'u.s.a.', 'u.s.', 'us', 'new mexico', 'california', 'texas', 'massachusetts', 'illinois',
    'colorado', 'florida', 'north carolina', 'south carolina', 'virginia', 'new jersey',
    'pennsylvania', 'ohio', 'michigan', 'minnesota', 'arizona', 'utah', 'oregon', 'tennessee',
    'maryland', 'wisconsin', 'missouri', 'connecticut', 'indiana', 'washington state', 'nevada',
    'kentucky', 'louisiana', 'alabama', 'iowa', 'kansas', 'oklahoma', 'nebraska', 'idaho',
    'new hampshire', 'rhode island', 'delaware', 'hawaii', 'alaska', 'vermont', 'indianapolis']),
  mexico: P('country', 'central-america', 'Mexico', ['mexico', 'méxico']),
  'costa-rica': P('country', 'central-america', 'Costa Rica', ['costa rica']),
  brazil: P('country', 'south-america', 'Brazil', ['brazil', 'brasil']),
  argentina: P('country', 'south-america', 'Argentina', ['argentina']),
  colombia: P('country', 'south-america', 'Colombia', ['colombia']),
  chile: P('country', 'south-america', 'Chile', ['chile']),
  peru: P('country', 'south-america', 'Peru', ['peru', 'perú']),
  uruguay: P('country', 'south-america', 'Uruguay', ['uruguay']),

  china: P('country', 'eastern-asia', 'China', ['china', 'prc', "people's republic of china"]),
  'hong-kong': P('country', 'eastern-asia', 'Hong Kong', ['hong kong', 'hong kong sar']),
  taiwan: P('country', 'eastern-asia', 'Taiwan', ['taiwan']),
  japan: P('country', 'eastern-asia', 'Japan', ['japan']),
  'south-korea': P('country', 'eastern-asia', 'South Korea', ['south korea', 'korea', 'republic of korea']),
  singapore: P('country', 'south-eastern-asia', 'Singapore', ['singapore']),
  malaysia: P('country', 'south-eastern-asia', 'Malaysia', ['malaysia']),
  indonesia: P('country', 'south-eastern-asia', 'Indonesia', ['indonesia']),
  philippines: P('country', 'south-eastern-asia', 'Philippines', ['philippines']),
  vietnam: P('country', 'south-eastern-asia', 'Vietnam', ['vietnam', 'viet nam']),
  thailand: P('country', 'south-eastern-asia', 'Thailand', ['thailand']),

  pakistan: P('country', 'southern-asia', 'Pakistan', ['pakistan']),
  bangladesh: P('country', 'southern-asia', 'Bangladesh', ['bangladesh']),
  'sri-lanka': P('country', 'southern-asia', 'Sri Lanka', ['sri lanka']),
  nepal: P('country', 'southern-asia', 'Nepal', ['nepal']),

  israel: P('country', 'western-asia', 'Israel', ['israel']),
  'saudi-arabia': P('country', 'western-asia', 'Saudi Arabia', ['saudi arabia', 'ksa', 'saudi']),
  qatar: P('country', 'western-asia', 'Qatar', ['qatar']),
  bahrain: P('country', 'western-asia', 'Bahrain', ['bahrain']),
  oman: P('country', 'western-asia', 'Oman', ['oman']),
  kuwait: P('country', 'western-asia', 'Kuwait', ['kuwait']),
  turkey: P('country', 'western-asia', 'Türkiye', ['turkey', 'türkiye', 'turkiye']),
  slovenia: P('country', 'southern-europe', 'Slovenia', ['slovenia']),

  egypt: P('country', 'northern-africa', 'Egypt', ['egypt']),
  morocco: P('country', 'northern-africa', 'Morocco', ['morocco', 'maroc']),
  tunisia: P('country', 'northern-africa', 'Tunisia', ['tunisia']),
  nigeria: P('country', 'western-africa', 'Nigeria', ['nigeria']),
  ghana: P('country', 'western-africa', 'Ghana', ['ghana']),
  senegal: P('country', 'western-africa', 'Senegal', ['senegal', 'sénégal']),
  kenya: P('country', 'eastern-africa', 'Kenya', ['kenya']),
  rwanda: P('country', 'eastern-africa', 'Rwanda', ['rwanda']),
  uganda: P('country', 'eastern-africa', 'Uganda', ['uganda']),
  ethiopia: P('country', 'eastern-africa', 'Ethiopia', ['ethiopia']),
  tanzania: P('country', 'eastern-africa', 'Tanzania', ['tanzania']),
  'south-africa': P('country', 'southern-africa', 'South Africa', ['south africa', 'rsa']),

  // ---------------------------------------------------------------- cities
  stockholm: P('city', 'sweden', 'Stockholm', ['stockholm']),
  gothenburg: P('city', 'sweden', 'Gothenburg', ['gothenburg', 'göteborg']),
  malmo: P('city', 'sweden', 'Malmö', ['malmo', 'malmö']),
  uppsala: P('city', 'sweden', 'Uppsala', ['uppsala']),
  oslo: P('city', 'norway', 'Oslo', ['oslo']),
  bergen: P('city', 'norway', 'Bergen', ['bergen']),
  trondheim: P('city', 'norway', 'Trondheim', ['trondheim']),
  copenhagen: P('city', 'denmark', 'Copenhagen', ['copenhagen', 'københavn']),
  aarhus: P('city', 'denmark', 'Aarhus', ['aarhus']),
  helsinki: P('city', 'finland', 'Helsinki', ['helsinki']),
  espoo: P('city', 'finland', 'Espoo', ['espoo']),
  tampere: P('city', 'finland', 'Tampere', ['tampere']),
  reykjavik: P('city', 'iceland', 'Reykjavík', ['reykjavik', 'reykjavík']),

  london: P('city', 'uk', 'London', ['london']),
  manchester: P('city', 'uk', 'Manchester', ['manchester']),
  edinburgh: P('city', 'uk', 'Edinburgh', ['edinburgh']),
  cambridge: P('city', 'uk', 'Cambridge', ['cambridge, uk']),
  bristol: P('city', 'uk', 'Bristol', ['bristol']),
  leeds: P('city', 'uk', 'Leeds', ['leeds']),
  glasgow: P('city', 'uk', 'Glasgow', ['glasgow']),
  dublin: P('city', 'ireland', 'Dublin', ['dublin']),
  cork: P('city', 'ireland', 'Cork', ['cork']),

  berlin: P('city', 'germany', 'Berlin', ['berlin']),
  munich: P('city', 'germany', 'Munich', ['munich', 'münchen']),
  hamburg: P('city', 'germany', 'Hamburg', ['hamburg']),
  frankfurt: P('city', 'germany', 'Frankfurt', ['frankfurt']),
  cologne: P('city', 'germany', 'Cologne', ['cologne']),
  stuttgart: P('city', 'germany', 'Stuttgart', ['stuttgart']),
  dusseldorf: P('city', 'germany', 'Düsseldorf', ['düsseldorf', 'dusseldorf']),
  karlsruhe: P('city', 'germany', 'Karlsruhe', ['karlsruhe']),
  amsterdam: P('city', 'netherlands', 'Amsterdam', ['amsterdam']),
  utrecht: P('city', 'netherlands', 'Utrecht', ['utrecht']),
  rotterdam: P('city', 'netherlands', 'Rotterdam', ['rotterdam']),
  eindhoven: P('city', 'netherlands', 'Eindhoven', ['eindhoven']),
  'the-hague': P('city', 'netherlands', 'The Hague', ['the hague']),
  paris: P('city', 'france', 'Paris', ['paris']),
  lyon: P('city', 'france', 'Lyon', ['lyon']),
  toulouse: P('city', 'france', 'Toulouse', ['toulouse']),
  bordeaux: P('city', 'france', 'Bordeaux', ['bordeaux']),
  brussels: P('city', 'belgium', 'Brussels', ['brussels']),
  antwerp: P('city', 'belgium', 'Antwerp', ['antwerp']),
  zurich: P('city', 'switzerland', 'Zurich', ['zurich', 'zürich']),
  geneva: P('city', 'switzerland', 'Geneva', ['geneva']),
  lausanne: P('city', 'switzerland', 'Lausanne', ['lausanne']),
  basel: P('city', 'switzerland', 'Basel', ['basel']),
  vienna: P('city', 'austria', 'Vienna', ['vienna', 'wien']),

  madrid: P('city', 'spain', 'Madrid', ['madrid']),
  barcelona: P('city', 'spain', 'Barcelona', ['barcelona']),
  valencia: P('city', 'spain', 'Valencia', ['valencia']),
  malaga: P('city', 'spain', 'Málaga', ['malaga']),
  lisbon: P('city', 'portugal', 'Lisbon', ['lisbon', 'lisboa']),
  porto: P('city', 'portugal', 'Porto', ['porto']),
  milan: P('city', 'italy', 'Milan', ['milan', 'milano']),
  rome: P('city', 'italy', 'Rome', ['rome', 'roma']),
  turin: P('city', 'italy', 'Turin', ['turin']),
  athens: P('city', 'greece', 'Athens', ['athens']),
  zagreb: P('city', 'croatia', 'Zagreb', ['zagreb']),
  belgrade: P('city', 'serbia', 'Belgrade', ['belgrade']),

  warsaw: P('city', 'poland', 'Warsaw', ['warsaw']),
  krakow: P('city', 'poland', 'Kraków', ['krakow', 'kraków']),
  wroclaw: P('city', 'poland', 'Wrocław', ['wroclaw']),
  gdansk: P('city', 'poland', 'Gdańsk', ['gdansk']),
  prague: P('city', 'czechia', 'Prague', ['prague']),
  brno: P('city', 'czechia', 'Brno', ['brno']),
  bratislava: P('city', 'slovakia', 'Bratislava', ['bratislava']),
  budapest: P('city', 'hungary', 'Budapest', ['budapest']),
  bucharest: P('city', 'romania', 'Bucharest', ['bucharest']),
  cluj: P('city', 'romania', 'Cluj', ['cluj']),
  sofia: P('city', 'bulgaria', 'Sofia', ['sofia']),
  tallinn: P('city', 'estonia', 'Tallinn', ['tallinn']),
  tartu: P('city', 'estonia', 'Tartu', ['tartu']),
  riga: P('city', 'latvia', 'Riga', ['riga']),
  vilnius: P('city', 'lithuania', 'Vilnius', ['vilnius']),
  kaunas: P('city', 'lithuania', 'Kaunas', ['kaunas']),

  pune: P('city', 'india', 'Pune', ['pune']),
  mumbai: P('city', 'india', 'Mumbai', ['mumbai', 'navi mumbai']),
  thane: P('city', 'india', 'Thane', ['thane']),
  nagpur: P('city', 'india', 'Nagpur', ['nagpur']),
  bengaluru: P('city', 'india', 'Bengaluru', ['bengaluru', 'bangalore']),
  mysore: P('city', 'india', 'Mysuru', ['mysore', 'mysuru']),
  hyderabad: P('city', 'india', 'Hyderabad', ['hyderabad']),
  chennai: P('city', 'india', 'Chennai', ['chennai']),
  coimbatore: P('city', 'india', 'Coimbatore', ['coimbatore']),
  delhi: P('city', 'india', 'Delhi', ['delhi', 'new delhi']),
  gurgaon: P('city', 'india', 'Gurugram', ['gurgaon', 'gurugram']),
  noida: P('city', 'india', 'Noida', ['noida']),
  kolkata: P('city', 'india', 'Kolkata', ['kolkata']),
  ahmedabad: P('city', 'india', 'Ahmedabad', ['ahmedabad']),
  vadodara: P('city', 'india', 'Vadodara', ['vadodara']),
  kochi: P('city', 'india', 'Kochi', ['kochi', 'cochin']),
  trivandrum: P('city', 'india', 'Thiruvananthapuram', ['trivandrum', 'thiruvananthapuram']),
  jaipur: P('city', 'india', 'Jaipur', ['jaipur']),
  indore: P('city', 'india', 'Indore', ['indore']),
  chandigarh: P('city', 'india', 'Chandigarh', ['chandigarh']),
  bhubaneswar: P('city', 'india', 'Bhubaneswar', ['bhubaneswar']),
  visakhapatnam: P('city', 'india', 'Visakhapatnam', ['visakhapatnam']),

  dubai: P('city', 'uae', 'Dubai', ['dubai']),
  'abu-dhabi': P('city', 'uae', 'Abu Dhabi', ['abu dhabi']),
  sharjah: P('city', 'uae', 'Sharjah', ['sharjah']),

  toronto: P('city', 'canada', 'Toronto', ['toronto']),
  ottawa: P('city', 'canada', 'Ottawa', ['ottawa']),
  mississauga: P('city', 'canada', 'Mississauga', ['mississauga']),
  kitchener: P('city', 'canada', 'Kitchener', ['kitchener']),
  waterloo: P('city', 'canada', 'Waterloo', ['waterloo']),
  vancouver: P('city', 'canada', 'Vancouver', ['vancouver']),
  burnaby: P('city', 'canada', 'Burnaby', ['burnaby']),
  'victoria-bc': P('city', 'canada', 'Victoria', ['victoria, bc']),
  calgary: P('city', 'canada', 'Calgary', ['calgary']),
  edmonton: P('city', 'canada', 'Edmonton', ['edmonton']),
  montreal: P('city', 'canada', 'Montreal', ['montreal', 'montréal']),
  winnipeg: P('city', 'canada', 'Winnipeg', ['winnipeg']),
  halifax: P('city', 'canada', 'Halifax', ['halifax']),

  sydney: P('city', 'australia', 'Sydney', ['sydney']),
  melbourne: P('city', 'australia', 'Melbourne', ['melbourne']),
  brisbane: P('city', 'australia', 'Brisbane', ['brisbane']),
  perth: P('city', 'australia', 'Perth', ['perth']),
  adelaide: P('city', 'australia', 'Adelaide', ['adelaide']),
  canberra: P('city', 'australia', 'Canberra', ['canberra']),
  auckland: P('city', 'new-zealand', 'Auckland', ['auckland']),
  wellington: P('city', 'new-zealand', 'Wellington', ['wellington']),

  'new-york': P('city', 'usa', 'New York', ['new york', 'nyc', 'manhattan', 'brooklyn']),
  'san-francisco': P('city', 'usa', 'San Francisco Bay Area', ['san francisco', 'bay area',
    'palo alto', 'mountain view', 'menlo park', 'sunnyvale', 'santa clara', 'oakland',
    'san jose, ca', 'san jose, california', 'redwood city', 'cupertino', 'south san francisco']),
  seattle: P('city', 'usa', 'Seattle', ['seattle', 'bellevue, wa', 'redmond', 'kirkland, wa']),
  boston: P('city', 'usa', 'Boston', ['boston', 'cambridge, ma', 'cambridge, massachusetts', 'somerville, ma']),
  austin: P('city', 'usa', 'Austin', ['austin']),
  dallas: P('city', 'usa', 'Dallas', ['dallas', 'plano', 'irving, tx', 'fort worth']),
  houston: P('city', 'usa', 'Houston', ['houston']),
  chicago: P('city', 'usa', 'Chicago', ['chicago']),
  denver: P('city', 'usa', 'Denver', ['denver', 'boulder']),
  'los-angeles': P('city', 'usa', 'Los Angeles', ['los angeles', 'santa monica', 'irvine', 'pasadena', 'culver city']),
  'san-diego': P('city', 'usa', 'San Diego', ['san diego']),
  atlanta: P('city', 'usa', 'Atlanta', ['atlanta']),
  miami: P('city', 'usa', 'Miami', ['miami']),
  'washington-dc': P('city', 'usa', 'Washington, D.C.', ['washington, dc', 'washington dc',
    'washington, d.c.', 'district of columbia', 'arlington, va', 'reston', 'mclean']),
  philadelphia: P('city', 'usa', 'Philadelphia', ['philadelphia']),
  pittsburgh: P('city', 'usa', 'Pittsburgh', ['pittsburgh']),
  raleigh: P('city', 'usa', 'Raleigh–Durham', ['raleigh', 'durham, nc', 'research triangle']),
  'salt-lake-city': P('city', 'usa', 'Salt Lake City', ['salt lake city', 'lehi']),
  portland: P('city', 'usa', 'Portland', ['portland, or', 'portland, oregon']),
  phoenix: P('city', 'usa', 'Phoenix', ['phoenix', 'scottsdale', 'tempe']),
  minneapolis: P('city', 'usa', 'Minneapolis', ['minneapolis']),
  detroit: P('city', 'usa', 'Detroit', ['detroit']),
  nashville: P('city', 'usa', 'Nashville', ['nashville']),

  'mexico-city': P('city', 'mexico', 'Mexico City', ['mexico city', 'ciudad de méxico', 'cdmx']),
  guadalajara: P('city', 'mexico', 'Guadalajara', ['guadalajara']),
  monterrey: P('city', 'mexico', 'Monterrey', ['monterrey']),
  'sao-paulo': P('city', 'brazil', 'São Paulo', ['sao paulo', 'são paulo']),
  'rio-de-janeiro': P('city', 'brazil', 'Rio de Janeiro', ['rio de janeiro']),
  'buenos-aires': P('city', 'argentina', 'Buenos Aires', ['buenos aires']),
  bogota: P('city', 'colombia', 'Bogotá', ['bogota', 'bogotá']),
  medellin: P('city', 'colombia', 'Medellín', ['medellin', 'medellín']),
  santiago: P('city', 'chile', 'Santiago', ['santiago, chile', 'santiago de chile']),
  lima: P('city', 'peru', 'Lima', ['lima, peru', 'lima, perú']),
  montevideo: P('city', 'uruguay', 'Montevideo', ['montevideo']),

  beijing: P('city', 'china', 'Beijing', ['beijing']),
  shanghai: P('city', 'china', 'Shanghai', ['shanghai']),
  shenzhen: P('city', 'china', 'Shenzhen', ['shenzhen']),
  hangzhou: P('city', 'china', 'Hangzhou', ['hangzhou']),
  guangzhou: P('city', 'china', 'Guangzhou', ['guangzhou']),
  taipei: P('city', 'taiwan', 'Taipei', ['taipei']),
  tokyo: P('city', 'japan', 'Tokyo', ['tokyo']),
  osaka: P('city', 'japan', 'Osaka', ['osaka']),
  seoul: P('city', 'south-korea', 'Seoul', ['seoul']),
  'kuala-lumpur': P('city', 'malaysia', 'Kuala Lumpur', ['kuala lumpur']),
  jakarta: P('city', 'indonesia', 'Jakarta', ['jakarta']),
  manila: P('city', 'philippines', 'Metro Manila', ['manila', 'makati', 'taguig', 'pasig', 'quezon city']),
  'ho-chi-minh-city': P('city', 'vietnam', 'Ho Chi Minh City', ['ho chi minh', 'hcmc', 'saigon']),
  hanoi: P('city', 'vietnam', 'Hanoi', ['hanoi']),
  bangkok: P('city', 'thailand', 'Bangkok', ['bangkok']),

  karachi: P('city', 'pakistan', 'Karachi', ['karachi']),
  lahore: P('city', 'pakistan', 'Lahore', ['lahore']),
  islamabad: P('city', 'pakistan', 'Islamabad', ['islamabad']),
  dhaka: P('city', 'bangladesh', 'Dhaka', ['dhaka']),
  colombo: P('city', 'sri-lanka', 'Colombo', ['colombo']),

  'tel-aviv': P('city', 'israel', 'Tel Aviv', ['tel aviv', 'tel-aviv', 'herzliya']),
  riyadh: P('city', 'saudi-arabia', 'Riyadh', ['riyadh']),
  jeddah: P('city', 'saudi-arabia', 'Jeddah', ['jeddah']),
  doha: P('city', 'qatar', 'Doha', ['doha']),
  istanbul: P('city', 'turkey', 'Istanbul', ['istanbul']),
  ljubljana: P('city', 'slovenia', 'Ljubljana', ['ljubljana']),

  cairo: P('city', 'egypt', 'Cairo', ['cairo']),
  casablanca: P('city', 'morocco', 'Casablanca', ['casablanca']),
  lagos: P('city', 'nigeria', 'Lagos', ['lagos']),
  abuja: P('city', 'nigeria', 'Abuja', ['abuja']),
  accra: P('city', 'ghana', 'Accra', ['accra']),
  nairobi: P('city', 'kenya', 'Nairobi', ['nairobi']),
  kigali: P('city', 'rwanda', 'Kigali', ['kigali']),
  'cape-town': P('city', 'south-africa', 'Cape Town', ['cape town']),
  johannesburg: P('city', 'south-africa', 'Johannesburg', ['johannesburg', 'sandton']),
};

/** Coarsest first. A role carries one value per level, any of them null. */
export const LEVELS = ['continent', 'region', 'country', 'city'];

export const PLACE_KEYS = Object.keys(PLACES);

/**
 * Keys that moved -- when the tree adopted M49, and when the province level
 * was folded into its countries -- so a profile or a stored role written
 * against an old shape still resolves. Dropping a pick silently is the one
 * thing a rename must not do. A province widens to its country, which is
 * the nearest thing that still exists and never narrower than what was
 * picked.
 */
export const PLACE_ALIAS = {
  nordics: 'northern-europe',
  'british-isles': 'northern-europe',
  'south-asia': 'southern-asia',
  'middle-east': 'western-asia',
  'australia-nz': 'australia-new-zealand',
  'north-america': 'americas',

  ontario: 'canada', 'british-columbia': 'canada', alberta: 'canada',
  quebec: 'canada', manitoba: 'canada', 'nova-scotia': 'canada',
  maharashtra: 'india', karnataka: 'india', telangana: 'india',
  'tamil-nadu': 'india', 'delhi-ncr': 'india', haryana: 'india',
  'uttar-pradesh': 'india', 'west-bengal': 'india', gujarat: 'india',
  kerala: 'india',
  nsw: 'australia', 'victoria-au': 'australia', queensland: 'australia',
  us: 'usa', 'united-states': 'usa', 'united-states-of-america': 'usa', america: 'usa',
  'united-kingdom': 'uk', 'great-britain': 'uk', britain: 'uk', england: 'uk',
  'united-arab-emirates': 'uae', korea: 'south-korea', 'republic-of-korea': 'south-korea',
  turkiye: 'turkey', 'türkiye': 'turkey', ksa: 'saudi-arabia', 'czech-republic': 'czechia',
  'latin-america': 'americas', latam: 'americas', apac: 'asia', emea: 'europe',
  'southeast-asia': 'south-eastern-asia', 'east-asia': 'eastern-asia',
  'bay-area': 'san-francisco', nyc: 'new-york', 'silicon-valley': 'san-francisco',
};
export const resolvePlace = (k) => (PLACES[k] ? k : (PLACE_ALIAS[k] ?? k));
export const placeLabel = (k) => PLACES[k]?.label ?? null;
export const placeLevel = (k) => PLACES[k]?.level ?? null;
export const placeParent = (k) => PLACES[k]?.parent ?? null;

/** Root-first chain of keys down to `key`, e.g. europe → germany → berlin. */
export function placePath(key) {
  const out = [];
  for (let k = key; k; k = PLACES[k]?.parent ?? null) {
    out.unshift(k);
    if (!PLACES[k]) break;
  }
  return out;
}

/** Everything one level below `parent`, or every continent when parent is null. */
export const placeChildren = (parent = null) =>
  PLACE_KEYS.filter((k) => (PLACES[k].parent ?? null) === parent);

/** The chain a key sits on, as `{ continent, region, country, city }`. */
export function placeChain(key) {
  const chain = { continent: null, region: null, country: null, city: null };
  for (const k of placePath(key)) if (PLACES[k]) chain[PLACES[k].level] = k;
  return chain;
}

const REMOTE = /\b(remote|work from home|wfh|distributed|anywhere|hybrid)\b/i;

/**
 * A location token matches only on a whole-word boundary.
 *
 * The previous check ended with `startsWith(' ' + token)`, which has no
 * boundary on the right — so "india" matched "Indianapolis, IN" and "uk"
 * matched "Ukraine", defeating the very thing the code claimed to prevent.
 * Tokens contain spaces and commas ("united arab emirates", "victoria, bc"),
 * so \b is not enough: the guard is "no alphanumeric either side".
 */
const tokenCache = new Map();
function tokenHit(padded, token) {
  let re = tokenCache.get(token);
  if (!re) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, 'i');
    tokenCache.set(token, re);
  }
  return re.test(padded);
}

// Finest level first, so the deepest thing a string names is what wins:
// "Berlin, Germany" is Berlin, a bare "Germany" is Germany, and "EMEA" is
// the continent.
const BY_DEPTH = [...LEVELS].reverse()
  .flatMap((level) => PLACE_KEYS.filter((k) => PLACES[k].level === level));

/**
 * Where a posting is: the whole chain plus `place`, the deepest key matched.
 *
 * Classification is independent of what the profile wants — the dashboard
 * has to be able to say where a role is before asking whether you want it.
 */
export function locate(location = '') {
  const s = ` ${location.toLowerCase()} `;
  const remote = REMOTE.test(location);
  for (const key of BY_DEPTH) {
    for (const token of PLACES[key].tokens) {
      if (tokenHit(s, token)) return { ...placeChain(key), place: key, remote };
    }
  }
  return { continent: null, region: null, country: null, city: null, place: null, remote };
}

/** Is `key` somewhere above `other` in the tree? */
const isAncestorOf = (key, other) => placePath(other).includes(key) && key !== other;

/**
 * How well a located posting matches the profile's picks.
 *
 *   'any'        nothing was picked, so nowhere is wrong
 *   'preferred'  inside the selection
 *   'near'       inside something you picked, but a deeper pick narrowed past it
 *   'other'      outside everything you picked
 *
 * A pick means "here and everything under it" — UNTIL you pick something
 * under it, which then takes over. Europe alone is all of Europe; Europe
 * plus Germany is Germany; Europe plus Germany plus India is Germany and
 * India. That is one rule rather than one per level, and it is why the
 * picks are a single flat list.
 *
 * `want.places` is that list. The older `regions`/`countries`/`cities` keys
 * are folded in, and a key that is an ancestor of another in the same legacy
 * list is dropped: those lists meant a plain union, so "europe and nordics"
 * was all of Europe, not just the Nordics.
 */
export function picksOf(want = {}) {
  if (Array.isArray(want.places)) {
    return [...new Set(want.places.map(resolvePlace).filter((k) => PLACES[k]))];
  }
  const legacy = [...new Set([...(want.regions ?? []), ...(want.countries ?? []),
    ...(want.cities ?? [])].map(resolvePlace).filter((k) => PLACES[k]))];
  return legacy.filter((k) => !legacy.some((o) => isAncestorOf(o, k)));
}

export function locationFit(loc, want = {}) {
  const picks = picksOf(want);
  if (!picks.length) return 'any';

  // A pick with a picked descendant has been superseded by it.
  const effective = picks.filter((p) => !picks.some((o) => isAncestorOf(p, o)));
  const chain = LEVELS.map((l) => loc[l]).filter(Boolean);

  if (chain.some((k) => effective.includes(k))) return 'preferred';
  if (chain.some((k) => picks.includes(k))) return 'near';
  return 'other';
}

// ---------------------------------------------------------------- industry

/**
 * Industry catalogue, two levels deep.
 *
 * This replaces a single hardcoded financial-sector flag. The profile selects
 * which sectors it cares about (`want.industries`) and, inside them, which
 * sub-sectors (`want.sub_industries`); every ranked role carries both, so the
 * dashboard can filter on them and the digest can say what kind of employer
 * it is.
 *
 * Each entry -- industry and sub-industry alike -- has two kinds of evidence,
 * and the distinction is the whole reason this works:
 *
 *   name -- the company name is itself a sector word ("Monzo Bank"). Strong
 *           enough on its own.
 *   self -- the employer describes ITS OWN business that way. A bare keyword
 *           scan over descriptions was useless: it flagged 81 of 119
 *           companies, Hootsuite and Wolt among them, because "payments
 *           team", "investing in our people" and "financial services
 *           clients" all matched. These patterns require the sentence to be
 *           about the company itself.
 *
 * Order matters twice over. Industries are tried in declaration order, so the
 * broad "software" entry comes last and a fintech that also calls itself a
 * SaaS company is still tagged fintech. Within an industry, sub-sectors are
 * tried before the industry's own patterns, so the most specific verdict the
 * evidence supports is the one that wins.
 *
 * Sub-industry keys are unique across the whole catalogue (a test enforces
 * it), so a sub key alone identifies its parent and can be stored in one
 * column, selected in one checkbox list and filtered on by itself.
 */
export const INDUSTRIES = {
  fintech: {
    label: 'Fintech & banking',
    name: [
      'financial', '\\bfinance\\b', 'fintech', 'capital markets',
    ],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?: leading| global| largest| fastest[- ]growing)?"
        + '(?:[a-z ]{0,20})?(?:fintech|financial (?:services|technology|institution))',
      '(?:is|are) (?:a|an|the) (?:leading |global |licensed |regulated )?'
        + '(?:fintech|financial (?:services|technology) (?:company|firm|provider|group))',
    ],
    sub: {
      banking: {
        label: 'Banking',
        name: ['\\bbank\\b', '\\bbanco\\b', '\\bbanque\\b', 'bancorp', '\\bnbd\\b', 'neobank',
          'banking'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:bank|neobank)\\b",
          '(?:is|are) (?:a|an|the) (?:leading |global |licensed |regulated |digital )?'
            + '(?:bank|neobank)\\b',
          '\\b(?:licensed|regulated) (?:bank|financial institution)\\b',
          '\\bbanking[- ]as[- ]a[- ]service\\b',
        ],
      },
      payments: {
        label: 'Payments',
        name: ['payments', '\\bpay\\b', 'paytech', 'acquirer'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?payments? "
            + '(?:company|platform|provider|network|processor)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?payments? '
            + '(?:company|platform|provider|network|processor)',
          'money transfer (?:service|platform|company)',
        ],
      },
      insurance: {
        label: 'Insurance',
        name: ['insurance', 'insurer', 'assurance', 'reinsurance', 'insurtech'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:insurance|insurtech) "
            + '(?:company|provider|platform)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:insurance|insurtech) '
            + '(?:company|provider|platform|group)',
        ],
      },
      wealth: {
        label: 'Wealth & asset management',
        name: ['wealth', 'asset management', 'securities', 'brokerage', 'investment management'],
        self: [
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:asset manager'
            + '|investment (?:bank|manager|firm)|wealth (?:manager|management (?:firm|platform)))',
        ],
      },
      lending: {
        label: 'Lending & credit',
        name: ['mortgage', '\\blending\\b', '\\bcredit union\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:lending|lender|credit) "
            + '(?:company|platform|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:lending|credit|mortgage) '
            + '(?:company|platform|provider)',
          '\\bbuy now,? pay later\\b',
        ],
      },
      crypto: {
        label: 'Crypto & digital assets',
        name: ['crypto', 'blockchain', '\\bweb3\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:crypto|blockchain|digital asset)"
            + '[a-z]* (?:company|platform|exchange|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:crypto(?:currency)?|blockchain'
            + '|digital asset) (?:company|platform|exchange)',
        ],
      },
    },
  },

  health: {
    label: 'Health & life sciences',
    name: ['health'],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:healthcare|life sciences) "
        + '(?:company|platform|provider)',
      '(?:is|are) (?:a|an|the) (?:leading |global )?(?:healthcare|life sciences) '
        + '(?:company|platform|provider|group)',
    ],
    sub: {
      'digital-health': {
        label: 'Digital health',
        name: ['healthtech', 'health tech', 'digital health', 'telehealth', 'telemedicine'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:health tech|healthtech"
            + '|digital health|telehealth) (?:company|platform|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:health tech|healthtech'
            + '|digital health|telehealth) (?:company|platform|provider)',
        ],
      },
      biotech: {
        label: 'Biotech & pharma',
        name: ['biotech', 'pharma', 'therapeutics', 'genomics', 'bioscience'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:biotech(?:nology)?"
            + '|pharmaceutical) (?:company|platform)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:biotech(?:nology)?'
            + '|pharmaceutical) (?:company|group)',
        ],
      },
      medtech: {
        label: 'Medical devices & diagnostics',
        name: ['medtech', 'medical device', 'diagnostics', '\\bmedical\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:medtech|medical device"
            + '|diagnostics) (?:company|platform)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:medtech|medical device'
            + '|diagnostics) (?:company|provider)',
        ],
      },
      'care-delivery': {
        label: 'Care delivery',
        name: ['\\bclinics?\\b', '\\bhospitals?\\b', 'care group'],
        self: [
          '(?:is|are) (?:a|an|the) (?:leading |largest )?(?:clinic|hospital|care) '
            + '(?:group|network|chain|provider)',
        ],
      },
    },
  },

  ecommerce: {
    label: 'E-commerce & retail',
    name: ['commerce'],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?e-?commerce "
        + '(?:company|platform|business)',
      '(?:is|are) (?:a|an|the) (?:leading |global |largest )?e-?commerce '
        + '(?:company|platform|group|business)',
    ],
    sub: {
      marketplace: {
        label: 'Marketplaces',
        name: ['marketplace'],
        self: [
          // "we are a marketplace" on its own is not enough: Deliveroo's ads
          // say "we are no longer ONLY a marketplace", which the loose form
          // matched. Requiring "marketplace for <something>" or an explicit
          // qualifier keeps the sentence about what the company is.
          "we(?:'re| are) (?:a|an|the) (?:leading |global |largest )?(?:online )?marketplace for\\b",
          '(?:is|are) (?:a|an|the) (?:leading |global |largest )?online marketplace\\b',
        ],
      },
      'online-retail': {
        label: 'Online retail & D2C',
        name: ['retail', '\\bshop\\b', '\\bstores?\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:online retail"
            + '|direct[- ]to[- ]consumer|retail) (?:company|platform|business|brand)',
          '(?:is|are) (?:a|an|the) (?:leading |global |largest )?(?:online retailer'
            + '|retail (?:company|platform|group|business))',
        ],
      },
      grocery: {
        label: 'Grocery & food delivery',
        name: ['grocer', 'supermarket'],
        self: [
          '(?:is|are) (?:a|an|the) (?:leading |largest )?(?:online )?'
            + '(?:grocery|grocer|food delivery) (?:company|platform|retailer|service)',
        ],
      },
    },
  },

  gaming: {
    label: 'Gaming',
    name: ['gaming', 'interactive entertainment'],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?gaming (?:company|platform)",
      '(?:is|are) (?:a|an|the) (?:leading |global )?gaming (?:company|platform|group)',
    ],
    sub: {
      'game-studio': {
        label: 'Game studios',
        name: ['\\bgames\\b', 'game studio'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:game|games|video game) "
            + '(?:studio|company|developer|publisher)',
          '(?:is|are) (?:a|an|the) (?:leading |global |independent )?(?:game|games) '
            + '(?:studio|company|developer|publisher)',
        ],
      },
      gambling: {
        label: 'Betting & igaming',
        name: ['\\bbetting\\b', '\\bcasino\\b', 'igaming', 'gambling', '\\blottery\\b'],
        self: [
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:betting|gambling|igaming|casino) '
            + '(?:company|operator|platform|group)',
        ],
      },
      esports: {
        label: 'Esports',
        name: ['esports'],
        self: ['(?:is|are) (?:a|an|the) (?:leading |global )?esports (?:company|organi[sz]ation|platform)'],
      },
    },
  },

  travel: {
    label: 'Travel & mobility',
    name: ['travel', 'tourism'],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?travel (?:company|platform|provider)",
      '(?:is|are) (?:a|an|the) (?:leading |global )?travel (?:company|platform|group)',
    ],
    sub: {
      airlines: {
        label: 'Airlines & aviation',
        name: ['airline', 'airways', 'aviation'],
        self: ['(?:is|are) (?:a|an|the) (?:leading |global |national )?(?:airline|aviation (?:company|group))'],
      },
      hospitality: {
        label: 'Hospitality',
        name: ['\\bhotels?\\b', 'hospitality', '\\bresorts?\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?hospitality (?:company|platform|group)",
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:hospitality|hotel) '
            + '(?:company|platform|group|chain)',
        ],
      },
      booking: {
        label: 'Booking platforms',
        name: ['booking'],
        self: [
          '(?:is|are) (?:a|an|the) (?:leading |global |largest )?(?:travel|booking) '
            + '(?:booking )?(?:platform|marketplace|site)',
        ],
      },
      mobility: {
        label: 'Mobility & ride-hailing',
        name: ['mobility', 'rideshare', 'ride[- ]hailing', 'micromobility', '\\btransit\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:mobility|ride[- ]hailing"
            + '|transportation) (?:company|platform|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:mobility|ride[- ]hailing'
            + '|transportation) (?:company|platform|provider)',
        ],
      },
    },
  },

  logistics: {
    label: 'Logistics & supply chain',
    name: ['logistics', 'supply chain'],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:logistics|supply chain) "
        + '(?:company|platform|provider|network)',
      '(?:is|are) (?:a|an|the) (?:leading |global )?(?:logistics|supply chain) '
        + '(?:company|platform|provider|network)',
    ],
    sub: {
      freight: {
        label: 'Freight & shipping',
        name: ['freight', 'shipping', '\\bcargo\\b', 'maritime'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:freight|shipping) "
            + '(?:company|platform|provider|network)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:freight|shipping|ocean carrier) '
            + '(?:company|platform|provider|network)',
        ],
      },
      'last-mile': {
        label: 'Last-mile delivery',
        name: ['courier', 'delivery', 'last[- ]mile'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:last[- ]mile|delivery|courier) "
            + '(?:company|platform|provider|network|service)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:last[- ]mile|delivery|courier) '
            + '(?:company|platform|provider|network|service)',
        ],
      },
      warehousing: {
        label: 'Warehousing & fulfilment',
        name: ['warehous', 'fulfilment', 'fulfillment', '\\b3pl\\b'],
        self: [
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:fulfilment|fulfillment|warehousing'
            + '|third[- ]party logistics) (?:company|platform|provider|network)',
        ],
      },
    },
  },

  media: {
    label: 'Media & entertainment',
    name: ['\\bmedia\\b', 'entertainment'],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:media|entertainment) "
        + '(?:company|platform|group|service)',
      '(?:is|are) (?:a|an|the) (?:leading |global )?(?:media|entertainment) '
        + '(?:company|platform|group|service)',
    ],
    sub: {
      streaming: {
        label: 'Streaming & video',
        name: ['streaming', '\\bott\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?streaming (?:company|platform|service)",
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:streaming|video[- ]on[- ]demand) '
            + '(?:company|platform|service)',
        ],
      },
      music: {
        label: 'Music & audio',
        name: ['\\bmusic\\b', 'podcast', '\\baudio\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:music|audio|podcast) "
            + '(?:company|platform|service|label)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:music|audio|podcast) '
            + '(?:company|platform|service|label)',
        ],
      },
      publishing: {
        label: 'Publishing & news',
        name: ['publishing', 'publisher', '\\bnews\\b', '\\bmagazine\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:publishing|news) "
            + '(?:company|platform|group|organi[sz]ation)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:publishing|news|newspaper) '
            + '(?:company|platform|group|organi[sz]ation)',
        ],
      },
      advertising: {
        label: 'Advertising & adtech',
        name: ['advertising', 'ad[- ]?tech', '\\badvertis'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:advertising|ad[- ]?tech|marketing) "
            + '(?:company|platform|technology company)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:advertising|ad[- ]?tech|marketing) '
            + '(?:company|platform|technology company)',
        ],
      },
      broadcast: {
        label: 'Broadcast',
        name: ['broadcast', 'television'],
        self: [
          '(?:is|are) (?:a|an|the) (?:leading |global |national |public )?'
            + '(?:broadcaster|broadcasting (?:company|group))',
        ],
      },
    },
  },

  edtech: {
    label: 'Education',
    name: ['edtech', 'education'],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:education|edtech) "
        + '(?:company|platform|provider)',
      '(?:is|are) (?:a|an|the) (?:leading |global )?(?:education|edtech) '
        + '(?:company|platform|provider)',
    ],
    sub: {
      k12: {
        label: 'Schools & K-12',
        name: ['\\bschools?\\b', '\\bk-?12\\b'],
        self: ['(?:is|are) (?:a|an|the) (?:leading )?(?:k-?12|school) (?:platform|provider|group|network)'],
      },
      'higher-ed': {
        label: 'Higher education',
        name: ['universit', '\\bcollege\\b', 'academy'],
        self: ['(?:is|are) (?:a|an|the) (?:leading |public |private )?(?:university|college|business school)\\b'],
      },
      'professional-learning': {
        label: 'Professional learning',
        name: ['\\blearning\\b', 'upskilling', 'bootcamp', '\\btutor'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:e-?learning|online learning"
            + '|upskilling) (?:company|platform|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:e-?learning|online learning'
            + '|upskilling|professional (?:education|learning)) (?:company|platform|provider)',
        ],
      },
    },
  },

  energy: {
    label: 'Energy & climate',
    // No bare "grid" or "carbon": they match Grid Dynamics (an IT
    // consultancy) and Carbon Health (a clinic chain). Both words still
    // count in the self-description patterns, where context disambiguates.
    name: ['energy'],
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?energy (?:company|platform|provider)",
      '(?:is|are) (?:a|an|the) (?:leading |global )?energy (?:company|platform|provider|group)',
    ],
    sub: {
      renewables: {
        label: 'Renewables',
        name: ['solar', 'renewable', 'wind power', 'hydropower'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:renewable|clean|solar|wind) "
            + 'energy (?:company|platform|provider|developer)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:renewable|clean|solar|wind) '
            + 'energy (?:company|platform|provider|developer)',
        ],
      },
      utilities: {
        label: 'Utilities',
        name: ['utilities', '\\butility\\b', 'energy group'],
        self: [
          '(?:is|are) (?:a|an|the) (?:leading |largest |national )?(?:utility|energy utility) '
            + '(?:company|provider|group)',
        ],
      },
      'climate-tech': {
        label: 'Climate tech',
        name: ['\\bclimate\\b', 'cleantech', 'decarbon'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:climate tech|cleantech"
            + '|carbon removal) (?:company|platform|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:climate tech|cleantech'
            + '|carbon (?:removal|accounting)) (?:company|platform|provider)',
        ],
      },
      'oil-gas': {
        label: 'Oil & gas',
        name: ['petroleum', 'oil (?:and|&) gas'],
        self: ['(?:is|are) (?:a|an|the) (?:leading |global )?(?:oil (?:and|&) gas|petroleum) (?:company|group)'],
      },
    },
  },

  // Last, because its self-descriptions are the broadest: a fintech that also
  // calls itself a SaaS company is still tagged fintech. The sub-sectors are
  // the IT and software landscape, which is the one this profile targets.
  software: {
    label: 'Software & IT',
    // Not "tech" or "technologies": neither tagged a single employer in the
    // corpus, and both would reach into sectors checked after this one.
    name: ['software'],
    // "is a technology company" is NOT here, and that is the point. Measured
    // against the corpus it matched Wolt (food delivery, 5 ads), Stripe
    // (fintech, 30) and Cohere (AI, 126) -- every company on earth calls
    // itself a technology company. Only "software" names the sector.
    self: [
      "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?software (?:company|platform|provider)",
      '(?:is|are) (?:a|an|the) (?:leading |global )?software (?:company|platform|provider)',
    ],
    sub: {
      'b2b-saas': {
        label: 'B2B SaaS',
        name: ['\\bsaas\\b'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:saas|b2b software"
            + '|enterprise software) (?:company|platform|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:saas|b2b software'
            + '|enterprise software) (?:company|platform|provider)',
        ],
      },
      devtools: {
        label: 'Developer tools',
        name: ['devtools', 'developer tools'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?developer (?:tools|platform) "
            + '(?:company|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?developer (?:tools|experience) '
            + '(?:company|platform|provider)',
        ],
      },
      'cloud-infra': {
        label: 'Cloud & infrastructure',
        name: ['\\bcloud\\b', 'hosting', 'datacent', 'data cent'],
        // "is a cloud company" describes how the product is delivered, not
        // what sector it serves: it tagged D2L, which sells learning
        // software to schools, on all 32 of its ads. Cloud has to be the
        // thing being sold -- infrastructure, or hosting.
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:cloud infrastructure"
            + '|infrastructure|hosting) (?:company|platform|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:cloud infrastructure'
            + '|hosting) (?:company|platform|provider)',
        ],
      },
      cybersecurity: {
        label: 'Cybersecurity',
        name: ['cybersecurity', '\\bcyber\\b', '\\bsecurity\\b', 'infosec'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:cyber ?security|security) "
            + '(?:company|platform|provider|vendor)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:cyber ?security|security) '
            + '(?:company|platform|provider|vendor)',
        ],
      },
      'data-ai': {
        label: 'Data & AI',
        name: ['\\bdata', 'analytics', '\\bai\\b', 'machine learning'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:data|analytics|\\bai\\b"
            + '|machine learning|artificial intelligence) (?:company|platform|provider)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:data|analytics'
            + '|machine learning|artificial intelligence|\\bai\\b) '
            + '(?:company|platform|provider|infrastructure company)',
        ],
      },
      'it-services': {
        label: 'IT services & consulting',
        name: ['\\bit services\\b', 'consultancy', 'consulting', 'systems integrat',
          'outsourcing', 'infotech'],
        self: [
          "we(?:'re| are)(?: a| an| the)?(?:[a-z ]{0,20})?(?:it services|technology consulting"
            + '|digital (?:engineering|transformation)) (?:company|firm|provider|partner)',
          '(?:is|are) (?:a|an|the) (?:leading |global )?(?:it services|technology consulting'
            + '|digital (?:engineering|transformation)|systems integrat(?:or|ion)) '
            + '(?:company|firm|provider|partner)',
        ],
      },
    },
  },
};

/** Every industry key, in detection order. */
export const INDUSTRY_KEYS = Object.keys(INDUSTRIES);

/** Every sub-industry key, flat and in detection order. Keys are unique. */
export const SUB_INDUSTRY_KEYS = INDUSTRY_KEYS.flatMap((k) => Object.keys(INDUSTRIES[k].sub ?? {}));

// sub key -> { parent, label }, built once.
const SUB_INDEX = new Map(INDUSTRY_KEYS.flatMap((parent) =>
  Object.entries(INDUSTRIES[parent].sub ?? {}).map(([key, v]) => [key, { parent, label: v.label }])));

/**
 * The picker's data: `{ key, label, subs: [{ key, label }] }` per industry.
 * Both the profile page and the tracker filter build themselves from this, so
 * adding an industry here makes it selectable and filterable with no second
 * list to update.
 */
export const industryOptions = () => INDUSTRY_KEYS.map((key) => ({
  key,
  label: INDUSTRIES[key].label,
  subs: Object.entries(INDUSTRIES[key].sub ?? {}).map(([k, v]) => ({ key: k, label: v.label })),
}));

/** Human-readable name for an industry key, for a chip or a digest line. */
export const industryLabel = (key) => INDUSTRIES[key]?.label ?? null;

/** Human-readable name for a sub-industry key. */
export const subIndustryLabel = (key) => SUB_INDEX.get(key)?.label ?? null;

/** The industry a sub-industry key belongs to, or null if it is not one. */
export const subIndustryParent = (key) => SUB_INDEX.get(key)?.parent ?? null;

/**
 * Resolve whatever the profile listed -- an industry key or a sub-industry key
 * -- to `{ industry, sub }`. An unrecognised key is passed through as an
 * industry so a catalogue rename never silently drops a company list.
 */
export function resolveIndustryKey(key) {
  if (INDUSTRIES[key]) return { industry: key, sub: null };
  const s = SUB_INDEX.get(key);
  return s ? { industry: s.parent, sub: key } : { industry: key, sub: null };
}

// Compiled once: these run over every description in the corpus.
const COMPILED = INDUSTRY_KEYS.map((key) => ({
  key,
  name: new RegExp(INDUSTRIES[key].name.join('|'), 'i'),
  self: new RegExp(INDUSTRIES[key].self.join('|'), 'i'),
  subs: Object.entries(INDUSTRIES[key].sub ?? {}).map(([sk, v]) => ({
    key: sk,
    name: new RegExp(v.name.join('|'), 'i'),
    self: new RegExp(v.self.join('|'), 'i'),
  })),
}));

/**
 * Per-posting evidence of the employer's industry, as `{ industry, sub }`.
 *
 * Name evidence is checked for every industry before any description
 * evidence, so a company whose name says what it is never loses to another
 * sector's boilerplate. Within an industry the sub-sectors are checked
 * first, so "Monzo Bank" comes back as banking rather than bare fintech.
 * Only the first 900 characters of the description count: "about us" lives at
 * the top, and deeper matches are almost always incidental.
 */
export function industryDetect(company = '', description = '', department = '') {
  for (const c of COMPILED) {
    for (const s of c.subs) if (s.name.test(company)) return { industry: c.key, sub: s.key };
    if (c.name.test(company)) return { industry: c.key, sub: null };
  }
  const intro = description.slice(0, 900);
  for (const c of COMPILED) {
    for (const s of c.subs) if (s.self.test(intro)) return { industry: c.key, sub: s.key };
    if (c.self.test(intro)) return { industry: c.key, sub: null };
  }
  return { industry: null, sub: null };
}

/** Just the industry, for callers that do not care how specific it gets. */
export function industryOf(company = '', description = '', department = '') {
  return industryDetect(company, description, department).industry;
}

/**
 * Industry is a property of the employer, not of one posting, so per-posting
 * detection alone gets recall badly wrong: Stripe matched on 1 of 785 ads and
 * Adyen on 4. Roll the evidence up to the company before scoring anything.
 *
 * `known` maps an industry OR sub-industry key to explicit company names, for
 * employers whose name and boilerplate give nothing away (Stripe, Adyen,
 * Klarna, Wise...). An explicit listing always beats detection.
 *
 * Returns a Map of lowercased company name -> `{ industry, sub }`.
 */
export function industryCompanies(rows, known = {}) {
  const hits = new Map();     // company -> Map(industry -> count)
  const subHits = new Map();  // company -> Map(sub -> count)
  const totals = new Map();
  for (const r of rows) {
    const c = (r.company ?? '').toLowerCase();
    if (!c) continue;
    totals.set(c, (totals.get(c) ?? 0) + 1);
    const d = industryDetect(r.company, r.description ?? '', r.department ?? '');
    if (!d.industry) continue;
    if (!hits.has(c)) hits.set(c, new Map());
    const m = hits.get(c);
    m.set(d.industry, (m.get(d.industry) ?? 0) + 1);
    if (d.sub) {
      if (!subHits.has(c)) subHits.set(c, new Map());
      const sm = subHits.get(c);
      sm.set(d.sub, (sm.get(d.sub) ?? 0) + 1);
    }
  }

  const out = new Map();
  for (const [c, m] of hits) {
    // The best-evidenced industry wins, and it needs a tenth of the board
    // behind it. A SHARE rather than a count, because that is what the corpus
    // shows real sector boilerplate looks like: a company that says what it
    // is says it in nearly every ad -- Cohere 126 of 128, D2L 32 of 32 --
    // while a stray phrase turns up a handful of times on a huge board. The
    // old "two independent hits are enough" rule tagged Wolt from 5 ads of
    // 206 and Deliveroo from 2 of 203, which is noise, not evidence.
    //
    // Name evidence is unaffected: it matches every ad a company has, so it
    // always clears the share.
    //
    // Evidence is counted at the INDUSTRY level, so two different sub-sectors
    // of one industry corroborate each other rather than splitting the vote.
    let best = null;
    for (const [key, n] of m) if (!best || n > best.n) best = { key, n };
    if (!best || best.n / (totals.get(c) ?? 1) < 0.1) continue;

    // The sub-sector is then the best-evidenced one inside the winning
    // industry; it needs no separate threshold, the industry already cleared it.
    let sub = null;
    for (const [key, n] of subHits.get(c) ?? []) {
      if (subIndustryParent(key) !== best.key) continue;
      if (!sub || n > sub.n) sub = { key, n };
    }
    out.set(c, { industry: best.key, sub: sub?.key ?? null });
  }

  for (const [key, names] of Object.entries(known)) {
    const resolved = resolveIndustryKey(key);
    for (const n of names ?? []) out.set(String(n).toLowerCase(), resolved);
  }
  return out;
}

// ------------------------------------------------------------ sponsorship

/**
 * Postings that rule out sponsorship. These are dead ends for a candidate who
 * needs it -- worth a heavy penalty, because an otherwise perfect match that
 * can't legally hire you is worse than a mediocre one that can.
 */
/** Work-authorisation demands: denials that never say "sponsor" at all. */
const NO_AUTHORISATION = new RegExp([
  'must (?:be |already )?(?:be )?(?:legally )?(?:authori[sz]ed|eligible) to work',
  'must have (?:the )?(?:existing |valid |permanent )?right to work',
  'existing (?:and valid )?work (?:authori[sz]ation|permit|rights?)',
  'legally authori[sz]ed to work in',
  'citizens?,? (?:or )?(?:a )?permanent residents?',
  'must (?:be|have)[^.]{0,60}\\b(?:an? )?(?:valid|existing) work permit',
  'security clearance',
].join('|'), 'i');

/**
 * "Sponsor" on its own is not about visas: "we sponsor local hackathons",
 * "conference sponsorship is available". A sentence using the word only
 * counts when it also names a visa, work permit or immigration, or speaks of
 * job, employment or work sponsorship, or of sponsorship for this role.
 */
const SPONSOR_WORD = /\bsponsor/i;
const VISA_CONTEXT = new RegExp('\\b(?:' + [
  'visas?', 'work permits?', 'immigration', 'h-?1b', 'work authori[sz]ation', 'employment authori[sz]ation',
  'right to work', 'employment pass', 'blue card', 'green card', 'skilled worker',
  '(?:job|employment|work) sponsorship',
  '(?:this|the) (?:role|position|job|vacancy|opportunity)',
  // The standard US wording, often cut off after "U.S." by the sentence split.
  'now or in the future',
].join('|') + ')\\b', 'i');

/**
 * Payments postings: "BIN sponsorship ... (Visa, Mastercard)" is the card
 * network, not a visa. Such a sentence says nothing about the candidate.
 */
const CARD_TALK = /\b(?:mastercard|amex|american express|unionpay|card (?:networks?|schemes?|issuing|issuers?|programs?)|BIN sponsor\w*)\b|\bBIN\b/i;

/** Sponsorship ruled out (only read in a sentence that passes VISA_CONTEXT). */
const NO_SPONSORSHIP = new RegExp([
  'not (?:be )?(?:able|in a position) to (?:offer |provide )?(?:visa |job |employment |work )?sponsor',
  "(?:cannot|can ?not|can't|won't|will not|unable to|do(?:es)? not|don't|doesn't) (?:currently |presently )?(?:offer|provide|support|sponsor)[^.]{0,40}(?:sponsor|visa|immigration|work permit)",
  'no (?:visa |job |employment |work )?sponsorship',
  'without (?:the need for )?(?:visa |job |employment |work )?sponsorship',
  'sponsorship (?:is )?not (?:available|offered|provided|possible)',
  'not eligible for (?:visa |job |employment |work )?sponsorship',
].join('|'), 'i');

/** Sponsorship offered: every phrase names the visa, permit or job. */
const YES_SPONSORSHIP = new RegExp([
  'visa (?:sponsorship|assistance|support|help|processing)',
  '(?:job|employment|work|immigration) sponsorship',
  'immigration (?:support|assistance|help)',
  'work permit (?:support|assistance|sponsorship)',
  'relocation (?:and|&) visa',
  'visa (?:and|&) relocation (?:support|assistance|help|package)',
  'skilled worker visa',
  'sponsor(?:ship)?\\b[^.]{0,40}\\b(?:visas?|work permits?|h-?1b|work authori[sz]ation|employment pass|blue card)',
  '(?:visas?|work permits?|h-?1b|blue card|employment pass)[^.]{0,40}\\bsponsor',
  'sponsorship (?:is )?(?:available|provided|offered)',
  '(?:we|company|employer)[^.]{0,20}\\b(?:can|will|happily|are able to) sponsor',
].join('|'), 'i');

/** Negation anywhere in the same sentence flips an apparent offer. */
const NEGATION = /\b(?:not|no|non|never|unable|cannot|can't|won't|isn't|aren't|doesn't|don't|without|unfortunately|excluded|ineligible)\b/i;

/** Terms that make a sentence about sponsorship at all. */
const SPONSOR_TOPIC = /\b(?:sponsor\w*|visas?|work permits?|immigration|h-?1b)\b/i;

/**
 * Returns 'offered' | 'denied' | 'unknown'.
 *
 * Phrase matching alone got this backwards on real postings: "visa and
 * relocation support is not offered" matched the offer pattern, and the +0.15
 * bonus then pushed dead-end roles UP the ranking -- the exact inverse of what
 * a candidate needing sponsorship wants. So each sentence is judged on its own,
 * and a negated sentence counts as a denial.
 *
 * Denial wins over an offer when a posting contains both: explicit exclusion
 * language is rarely accidental, and the cost of a wasted application is higher
 * than the cost of ranking one borderline role too low.
 */
export function sponsorshipSignal(description = '') {
  if (!description) return 'unknown';

  let offered = false;
  let denied = false;

  for (const sentence of description.split(/(?<=[.!?\n])\s+/)) {
    // These never mention sponsorship by name, so no topic test applies.
    if (NO_AUTHORISATION.test(sentence)) { denied = true; continue; }

    // The bare word "sponsor" is not enough, for an offer or a denial.
    if (CARD_TALK.test(sentence)) continue;
    if (SPONSOR_WORD.test(sentence) && !VISA_CONTEXT.test(sentence)) continue;
    if (NO_SPONSORSHIP.test(sentence)) { denied = true; continue; }

    // An offer phrase only counts inside a sentence that is actually about
    // sponsorship, and only when that sentence is not negated.
    if (!SPONSOR_TOPIC.test(sentence)) continue;
    if (YES_SPONSORSHIP.test(sentence)) {
      if (NEGATION.test(sentence)) denied = true;
      else offered = true;
    }
  }

  if (denied) return 'denied';
  if (offered) return 'offered';
  return 'unknown';
}

// ---------------------------------------------------------------- titles

const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

const STOP = new Set(['the', 'and', 'for', 'of', 'a', 'an']);

/**
 * Pattern words must appear in the title IN ORDER, with at most two filler
 * words total between them.
 *
 * Both halves matter. Dropping short words loses "VP", collapsing "VP
 * Engineering" to "engineering" -- which then matches every engineering title
 * there is. Ignoring order lets "Senior Business Operations Manager,
 * Engineering" satisfy "Senior Engineering Manager". Both produced real
 * false positives at the top of the ranking.
 */
const phraseMatch = (title, pattern) => {
  const words = normalize(pattern).split(' ').filter((w) => w.length >= 2 && !STOP.has(w));
  if (!words.length) return false;

  const titleWords = normalize(title).split(' ');
  let at = -1;
  let gaps = 0;
  for (const w of words) {
    const next = titleWords.indexOf(w, at + 1);
    if (next < 0) return false;
    if (at >= 0) gaps += next - at - 1;
    at = next;
  }
  // One filler word is normal ("Senior Manager, Software Engineering" against
  // "Senior Manager Engineering"). Two lets unrelated roles through -- "Senior
  // Business Operations Manager, Engineering" matched "Senior Manager
  // Engineering" at a gap of 2.
  return gaps <= 1;
};

const IC_SIGNALS = /\b(engineer|developer|architect|analyst|scientist|designer|consultant|specialist|administrator)\b/i;
const LEAD_SIGNALS = /\b(manager|director|head|vp|vice president|lead|chief)\b/i;

/**
 * Returns { tier, matched } where tier is:
 *   'primary'     exactly what they want
 *   'fallback'    acceptable
 *   'conditional' only valid when the industry condition holds
 *   'ic'          individual-contributor role -- wrong level
 *   null          no signal
 */
export function titleTier(title = '', cfg = {}) {
  const t = cfg.titles ?? {};

  // Gate on the head role before pattern matching. "Staff Software Engineer,
  // Risk Data Engineering" is an IC posting and must never be eligible for a
  // manager pattern, however the words line up. Note \bengineer\b does not
  // match "Engineering", so "Engineering Manager" stays on the leadership side.
  const isLead = LEAD_SIGNALS.test(title);
  if (!isLead) return { tier: IC_SIGNALS.test(title) ? 'ic' : null, matched: null };

  // Tiers are NOT checked in order: a shorter pattern in one tier can match
  // inside a longer pattern in another. "Engineering Manager" (primary) is a
  // substring of "Senior Engineering Manager" (fallback), so first-match-wins
  // scored every Senior EM as primary and left the fallback tier empty.
  // The most specific pattern — the one matching the most words — decides.
  let best = null;
  const consider = (patterns, tier) => {
    for (const p of patterns ?? []) {
      if (!phraseMatch(title, p)) continue;
      const words = normalize(p).split(' ').filter((w) => w.length >= 2 && !STOP.has(w)).length;
      if (!best || words > best.words) best = { tier, matched: p, words };
    }
  };

  consider(t.primary, 'primary');
  // There used to be a third "conditional" tier whose titles only counted at
  // an employer in a given industry -- Director/VP at a bank. It scored
  // -0.45 everywhere else, which made a senior title at the wrong employer
  // rank below a weak match. The tier is gone: these titles are ordinary
  // fallbacks now, and industry is a label rather than a gate.
  consider(t.fallback, 'fallback');

  if (best) return { tier: best.tier, matched: best.matched };
  return { tier: 'lead-other', matched: null };
}

// ---------------------------------------------------------------- scoring

const TITLE_WEIGHT = {
  primary: 0.25,
  fallback: 0.12,
  'lead-other': 0.0,
  ic: -0.30,                  // wrong level, regardless of topical similarity
  null: -0.05,
};

const REGION_WEIGHT = {
  any: 0,         // no region chosen: nowhere is wrong, so nothing moves
  preferred: 0.18,
  // Inside a chosen region but outside the countries or cities picked under
  // it. Still reachable -- a commute or a short move, not a visa and an
  // ocean -- so it is marked down, not written off like a wrong continent.
  near: -0.15,
  remote: 0.06,   // remote without a named preferred region: plausible, unproven
  other: -0.40,   // right role, wrong continent
};

/** Only applied when the profile says sponsorship is required. */
const SPONSOR_WEIGHT = {
  offered: 0.15,
  // On a government register of visa sponsors but silent in the posting:
  // evidence the employer can sponsor, not a promise for this role.
  licensed: 0.08,
  denied: -0.40,  // cannot legally hire you; rank below weaker but viable roles
  unknown: 0,
};

/**
 * A bonus for a targeted sector, and deliberately NOT a penalty for anything
 * else.
 *
 * The flag this replaced worked the other way round: a senior title scored
 * -0.45 at any employer outside the sector, which buried good roles at
 * employers the detector simply had nothing on. Detection coverage is partial
 * by design -- most tech companies never say what sector they are in -- so an
 * untagged employer means "unknown", never "wrong". Only evidence moves the
 * number, and only upwards.
 *
 * A matched sub-sector is worth more than its parent because it is the more
 * specific claim: "Cybersecurity", when cybersecurity is what the profile
 * asked for, says more than "Software & IT".
 */
const INDUSTRY_WEIGHT = {
  sub: 0.10,
  industry: 0.06,
  none: 0,
};

/**
 * Combine the embedding similarity with the structured signals.
 * Returns { score, tier, region, country, city, industry, sub_industry,
 * reasons } -- reasons are shown in the digest so a surprising rank is
 * always explainable.
 */
export function adjustScore(embedScore, job, want = {}, opts = {}) {
  const reasons = [];
  const { needsSponsorship = false, homeCountries = [] } = opts;

  const t = titleTier(job.title, want);
  // Prefer the company-level verdict when one was computed; fall back to
  // per-posting evidence for callers that score a single job in isolation.
  const detected = opts.industrySet
    ? (opts.industrySet.get((job.company ?? '').toLowerCase()) ?? null)
    : industryDetect(job.company, job.description ?? '', job.department ?? '');
  const industry = detected?.industry ?? null;
  const subIndustry = detected?.sub ?? null;

  const tierKey = t.tier;
  if (t.matched) {
    reasons.push(`${t.tier} title: ${t.matched}`);
  } else if (t.tier === 'ic') {
    reasons.push('individual-contributor level');
  }

  // Where it is, then how much you want it there. The two are separate
  // because the dashboard has to say where a role is whether or not you
  // asked for that place.
  const loc = locate(job.location ?? '');
  let regionKey = locationFit(loc, want);
  // A remote posting that names no region it belongs to is still plausible.
  if (regionKey === 'other' && !loc.region && loc.remote && want.remote_ok) regionKey = 'remote';

  const place = placeLabel(loc.place);
  if (regionKey === 'remote') reasons.push('remote, region unstated');
  else if (regionKey === 'other') reasons.push(`outside target regions${job.location ? `: ${job.location}` : ''}`);
  else if (regionKey === 'near') reasons.push(`${place} — outside the places you picked`);
  else if (place) reasons.push(`${place}${loc.remote ? ' / remote' : ''}`);

  // Industry is both an annotation and, when the profile targets it, a small
  // bonus. A role at an untagged employer is never penalised -- see
  // INDUSTRY_WEIGHT.
  const wantIndustries = new Set(want.industries ?? []);
  const wantSubs = new Set(want.sub_industries ?? []);
  let industryKey = 'none';
  if (subIndustry && wantSubs.has(subIndustry)) industryKey = 'sub';
  else if (industry && wantIndustries.has(industry)) industryKey = 'industry';

  if (industry) {
    const label = subIndustry
      ? `${industryLabel(industry)} / ${subIndustryLabel(subIndustry)}`
      : industryLabel(industry);
    reasons.push(industryKey === 'none' ? label : `targeted: ${label}`);
  }

  // Sponsorship only matters outside countries you can already work in.
  //
  // Matching the country NAME against the location string is not enough:
  // "Bengaluru, Karnataka" never says India, so a home-market role was being
  // charged the −0.40 visa penalty. And a plain substring made
  // "Indianapolis, IN" look like home. Now that the posting is placed
  // properly, home is simply "the place it resolved to", with a
  // boundary-matched fallback for a country the catalogue does not carry.
  const homeLoc = ` ${(job.location ?? '').toLowerCase()} `;
  const atHome = homeCountries.some((c) => {
    const key = c.toLowerCase().trim();
    const named = PLACES[resolvePlace(key.replace(/[^a-z0-9]+/g, '-'))]
      ? resolvePlace(key.replace(/[^a-z0-9]+/g, '-')) : locate(c).country;
    return loc.country === key || (named && loc.country === named)
      || (loc.place && placePath(loc.place).some((k) =>
        k === key || placeLabel(k).toLowerCase() === key))
      || tokenHit(homeLoc, key);
  });
  // Government registers (src/lib/sponsors.js), for the posting's own country.
  const licensed = opts.licensed?.(job.company ?? '', loc.country) ?? null;
  let sponsorship = 'n/a';
  let sponsorKey = 'unknown';
  if (needsSponsorship && !atHome) {
    sponsorship = sponsorshipSignal(job.description ?? '');
    sponsorKey = sponsorship;
    if (sponsorship === 'denied') reasons.push('states no sponsorship');
    else if (sponsorship === 'offered') reasons.push('sponsorship/relocation offered');
    else if (licensed) { sponsorKey = 'licensed'; reasons.push(`licensed visa sponsor (${placeLabel(licensed)} register)`); }
    else if (!job.description) reasons.push('sponsorship unknown (no description yet)');
  } else if (atHome) {
    reasons.push('already authorised here');
  }

  const score = embedScore
    + (TITLE_WEIGHT[tierKey] ?? 0)
    + REGION_WEIGHT[regionKey]
    + INDUSTRY_WEIGHT[industryKey]
    + (needsSponsorship && !atHome ? SPONSOR_WEIGHT[sponsorKey] : 0);

  return {
    score: Math.max(0, Math.min(1.5, score)),
    tier: tierKey,
    continent: loc.continent,
    region: loc.region ?? (loc.remote && !loc.place ? 'remote' : null),
    country: loc.country,
    city: loc.city,
    industry,
    sub_industry: subIndustry,
    sponsorship,
    licensed_sponsor: licensed,
    reasons,
  };
}
