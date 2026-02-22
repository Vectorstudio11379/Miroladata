export const STATE_ABBREVIATIONS: Record<string, string> = {
  "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas",
  "CA": "California", "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware",
  "FL": "Florida", "GA": "Georgia", "HI": "Hawaii", "ID": "Idaho",
  "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas",
  "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland",
  "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi",
  "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
  "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
  "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma",
  "OR": "Oregon", "PA": "Pennsylvania", "RI": "Rhode Island", "SC": "South Carolina",
  "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas", "UT": "Utah",
  "VT": "Vermont", "VA": "Virginia", "WA": "Washington", "WV": "West Virginia",
  "WI": "Wisconsin", "WY": "Wyoming", "DC": "District of Columbia",
};

export const STATE_NAME_TO_ABBR: Record<string, string> = Object.fromEntries(
  Object.entries(STATE_ABBREVIATIONS).map(([abbr, name]) => [name.toLowerCase(), abbr])
);

export const TOWNS_BY_STATE: Record<string, string[]> = {
  "NJ": [
    "aberdeen", "absecon", "allendale", "allenhurst", "allentown", "alpine", "andover",
    "asbury park", "atlantic city", "atlantic highlands", "audubon", "avalon", "avon-by-the-sea",
    "barnegat", "barnegat light", "barrington", "bay head", "bayonne", "beach haven",
    "beachwood", "bedminster", "belleville", "bellmawr", "belmar", "belvidere",
    "bergenfield", "berkeley heights", "berlin", "bernardsville", "beverly", "blackwood",
    "bloomfield", "bloomingdale", "bloomsbury", "bogota", "boonton", "bordentown",
    "bound brook", "bradley beach", "branchville", "brick", "brick township",
    "bridgeton", "bridgewater", "brielle", "brigantine", "brooklawn", "budd lake",
    "buena", "burlington", "butler", "byram",
    "caldwell", "califon", "camden", "cape may", "cape may court house", "cape may point",
    "carlstadt", "carneys point", "carteret", "cedar grove", "cedar knolls",
    "chatham", "cherry hill", "cherry hill township", "chesilhurst", "chester",
    "cinnaminson", "clark", "clayton", "clementon", "cliffside park", "clifton",
    "closter", "collingswood", "colonia", "colts neck", "columbia",
    "cranbury", "cranford", "cresskill",
    "deal", "deerfield", "delanco", "delran", "demarest", "denville", "dover",
    "dumont", "dunellen",
    "east brunswick", "east hanover", "east orange", "east rutherford",
    "east windsor", "eatontown", "edgewater", "edgewater park", "edison",
    "egg harbor city", "egg harbor township", "elizabeth", "elmer", "elmwood park",
    "emerson", "englewood", "englewood cliffs", "englishtown", "essex fells",
    "estell manor", "evesham", "ewing",
    "fair haven", "fair lawn", "fairfield", "fairview", "fanwood",
    "far hills", "flemington", "florence", "florham park",
    "fort lee", "franklin", "franklin lakes", "franklin park", "freehold",
    "frenchtown",
    "garfield", "garwood", "gibbsboro", "gibbstown", "glassboro",
    "glen gardner", "glen ridge", "glen rock", "gloucester city",
    "gloucester township", "green brook", "greenwich", "guttenberg",
    "hackensack", "hackettstown", "haddon heights", "haddon township",
    "haddonfield", "hainesport", "haledon", "hamburg", "hamilton",
    "hammonton", "hampton", "hanover", "harrington park", "harrison",
    "hasbrouck heights", "haworth", "hawthorne", "hazlet", "helmetta",
    "hewitt", "hi-nella", "highland park", "highlands", "hightstown",
    "hillsborough", "hillsdale", "hillside", "ho-ho-kus", "hoboken",
    "holmdel", "hopatcong", "hopewell", "howell",
    "irvington", "iselin", "island heights",
    "jackson", "jamesburg", "jersey city",
    "keansburg", "kearny", "kenilworth", "keyport", "kinnelon",
    "lakehurst", "lakewood", "lambertville", "landing", "lavallette",
    "lawnside", "lawrence", "lawrenceville", "lebanon", "leonia",
    "lincoln park", "linden", "lindenwold", "linwood", "little egg harbor",
    "little falls", "little ferry", "little silver", "livingston",
    "lodi", "long beach", "long branch", "longport", "lumberton", "lyndhurst",
    "madison", "magnolia", "mahwah", "manalapan", "manasquan",
    "manchester", "manville", "maple shade", "maplewood",
    "margate city", "marlboro", "marlton", "matawan", "maywood",
    "medford", "mendham", "metuchen", "middlesex", "middletown",
    "midland park", "milford", "millburn", "millstone", "milltown",
    "millville", "mine hill", "monmouth beach", "monmouth junction",
    "monroe", "monroe township", "montclair", "montgomery",
    "montvale", "montville", "moorestown", "morganville",
    "morristown", "morris plains", "morris township",
    "mount arlington", "mount ephraim", "mount holly", "mount laurel",
    "mount olive", "mountain lakes", "mountainside", "mullica hill",
    "national park", "neptune", "neptune city", "netcong",
    "new brunswick", "new milford", "new providence", "new vernon",
    "newark", "newton", "north arlington", "north bergen",
    "north brunswick", "north caldwell", "north haledon",
    "north plainfield", "northfield", "northvale", "norwood",
    "nutley",
    "oakland", "oaklyn", "oakhurst", "ocean", "ocean city", "ocean gate",
    "ocean grove", "ocean township", "oceanport", "ogdensburg",
    "old bridge", "old tappan", "oradell", "orange",
    "palisades park", "palmyra", "paramus", "park ridge",
    "parsippany", "parsippany-troy hills", "passaic", "paterson",
    "paulsboro", "peapack", "pedricktown", "pemberton", "pennington",
    "penns grove", "pennsauken", "pennsville", "pequannock",
    "perth amboy", "phillipsburg", "pine beach", "pine brook",
    "pine hill", "piscataway", "pitman", "plainfield", "plainsboro",
    "pleasantville", "pluckemin", "point pleasant", "point pleasant beach",
    "pompton lakes", "pompton plains", "port monmouth", "port republic",
    "princeton", "princeton junction",
    "rahway", "ramsey", "randolph", "raritan", "red bank", "ridgefield",
    "ridgefield park", "ridgewood", "ringwood", "river edge", "river vale",
    "robbinsville", "robinsville",
    "riverdale", "riverside", "riverton", "rochelle park", "rockaway",
    "roseland", "roselle", "roselle park", "rumson", "runnemede",
    "rutherford",
    "saddle brook", "saddle river", "salem", "sayreville", "scotch plains",
    "sea bright", "sea girt", "sea isle city", "seaside heights",
    "seaside park", "secaucus", "sewell", "short hills", "shrewsbury",
    "sicklerville", "skillman", "somerdale", "somers point",
    "somerset", "somerville", "south amboy", "south bound brook",
    "south brunswick", "south hackensack", "south orange",
    "south plainfield", "south river", "south toms river",
    "sparta", "spotswood", "spring lake", "spring lake heights",
    "springfield", "stafford", "stanhope", "stirling", "stockton",
    "stone harbor", "stratford", "succasunna", "summit", "surf city",
    "sussex", "swedesboro",
    "teaneck", "tenafly", "teterboro", "tinton falls", "toms river",
    "totowa", "trenton", "tuckerton", "turnersville",
    "union", "union beach", "union city", "upper montclair",
    "upper saddle river",
    "ventnor city", "verona", "vineland", "voorhees",
    "voorhees township",
    "waldwick", "wall", "wall township", "wallington", "wanaque", "warren",
    "washington", "washington township", "watchung", "wayne",
    "weehawken", "west caldwell", "west deptford", "west long branch",
    "west milford", "west new york", "west orange", "west paterson",
    "west windsor", "westfield", "westville", "westwood",
    "wharton", "whippany", "whitehouse station", "wildwood",
    "wildwood crest", "williamstown", "willingboro",
    "wood-ridge", "woodbridge", "woodbury", "woodbury heights", "woodcliff lake",
    "woodland park", "woodstown", "wyckoff",
    "berkeley", "berkeley township",
    "absecon highlands", "avenel", "browns mills", "burlington township",
    "cape may courthouse", "cliffwood", "collingswood borough",
    "deptford", "deptford township", "east windsor township",
    "egg harbor", "elwood", "ewing township", "folsom",
    "forked river", "franklin township", "galloway", "galloway township",
    "gloucester county", "green brook township", "greenwich township",
    "haddon township", "hamilton township", "hampton township",
    "highland park", "hillsborough township", "howell township",
    "jackson township", "lacey township", "little egg harbor township",
    "logan township", "lower township", "manalapan township",
    "manchester township", "mansfield township", "mantua",
    "mantua township", "maple shade township", "marlboro township",
    "medford lakes", "middle township", "monroe township",
    "moorestown township", "mount olive township",
    "north brunswick township", "ocean township", "old bridge township",
    "pemberton township", "piscataway township", "plumsted township",
    "raritan township", "readington", "readington township",
    "roxbury", "roxbury township",
    "south brunswick township", "south harrison township",
    "south toms river", "stafford township",
    "tabernacle", "tewksbury", "tewksbury township",
    "upper deerfield", "upper freehold", "upper township",
    "vernon", "vernon township", "vineland",
    "winslow", "winslow township", "woolwich", "woolwich township",
    "alpha", "annandale", "atco", "augusta", "basking ridge", "batsto", "bayville",
    "belford", "belle mead", "blairstown", "branchburg", "chesterfield", "clarksboro",
    "clinton township", "cologne", "columbus", "cookstown", "cream ridge", "dayton",
    "eastampton", "eastampton township", "elizabethport", "erial", "fieldsboro", "flanders",
    "fords", "fort dix", "franklinville", "freehold township", "gillette", "gladstone",
    "glendora", "glenwood", "greendell", "hainesport", "hamilton square", "harrisonville",
    "haskell", "highland lakes", "hopelawn", "jobstown", "keasbey", "kendall park",
    "kenvil", "kingston", "lake hiawatha", "lake hopatcong", "landisville", "lanoka harbor",
    "laurel springs", "laurence harbor", "ledgewood", "leonardo", "liberty corner",
    "lincroft", "long valley", "manahawkin", "mansfield township", "marmora",
    "martinsville", "mays landing", "mercerville", "merchantville", "mickleton",
    "millstone", "monroeville", "montague", "mt ephraim", "mt holly", "mt laurel",
    "mt royal", "new egypt", "new hanover", "newfield", "newfoundland", "newport",
    "north wildwood", "oak ridge", "ocean view", "oxford", "parlin", "pittsgrove",
    "pittstown", "pomona", "port elizabeth", "port murray", "port reading", "pottersville",
    "prospect park", "richland", "ringoes", "rio grande", "roebling", "rocky hill",
    "sewaren", "shamong", "smithville", "south harrison", "south orange",
    "southampton", "southampton township", "stanton", "stewartsville", "stockholm",
    "thorofare", "titusville", "towaco", "vauxhall", "villas", "wantage", "waretown",
    "wenonah", "west berlin", "west creek", "westampton", "westampton township",
    "whiting", "winfield", "moonachie",
  ],
  "NY": [
    "albany", "amherst", "amsterdam", "ardsley", "armonk", "astoria",
    "auburn", "babylon", "baldwinsville", "batavia", "bath", "bay shore",
    "beacon", "bedford", "bellmore", "bethpage", "binghamton", "bohemia",
    "brentwood", "brewster", "briarcliff manor", "bridgehampton",
    "brighton", "brockport", "bronx", "bronxville", "brooklyn",
    "buffalo", "canandaigua", "carle place", "carmel", "centereach",
    "central islip", "chappaqua", "cheektowaga", "clarence", "clay",
    "clifton park", "clyde", "cobleskill", "cohoes", "cold spring",
    "commack", "copiague", "corning", "cornwall", "cortland",
    "cortlandt manor", "croton-on-hudson",
    "deer park", "depew", "dobbs ferry", "dunkirk",
    "east aurora", "east hampton", "east meadow", "east northport",
    "east syracuse", "eastchester", "ellenville", "elmhurst", "elmira",
    "elmsford", "endicott", "farmingdale", "fishkill", "floral park",
    "flushing", "forest hills", "fredonia", "freeport", "fulton",
    "garden city", "gates", "geneseo", "geneva", "glen cove",
    "glens falls", "gloversville", "goshen", "great neck",
    "greece", "greenburgh", "greenport",
    "hamburg", "hampton bays", "harrison", "harrison", "hartsdale",
    "hastings-on-hudson", "hauppauge", "haverstraw", "hempstead",
    "henrietta", "herkimer", "hewlett", "hicksville", "holbrook",
    "homer", "hornell", "horseheads", "hudson", "hudson falls",
    "huntington", "hyde park",
    "irondequoit", "irvington", "islandia", "islip", "ithaca",
    "jackson heights", "jamaica", "jamestown", "johnson city",
    "katonah", "kings park", "kingston",
    "lake grove", "lake placid", "lake ronkonkoma", "larchmont",
    "latham", "levittown", "liberty", "lindenhurst", "lockport",
    "long beach", "long island city", "loudonville", "lynbrook",
    "mahopac", "mamaroneck", "manhasset", "manhattan",
    "massapequa", "massena", "mastic", "medford", "melville",
    "merrick", "middletown", "miller place", "mineola", "monroe",
    "monsey", "montauk", "monticello", "mount kisco", "mount vernon",
    "nanuet", "new city", "new hyde park", "new paltz",
    "new rochelle", "new york", "new york city", "newburgh",
    "niagara falls", "north babylon", "north tonawanda", "northport",
    "norwich", "nyack",
    "oceanside", "ogdensburg", "olean", "oneida", "oneonta",
    "orangeburg", "orchard park", "ossining", "oswego", "owego",
    "oyster bay",
    "palmyra", "patchogue", "pearl river", "peekskill",
    "pelham", "penfield", "penn yan", "pittsford", "plainview",
    "plattsburgh", "pleasantville", "port chester", "port jefferson",
    "port jervis", "port washington", "potsdam", "poughkeepsie",
    "queens",
    "ramsey", "red hook", "rhinebeck", "ridgewood",
    "riverhead", "rochester", "rockville centre", "rocky point",
    "rome", "ronkonkoma", "roslyn", "rye",
    "sag harbor", "saranac lake", "saratoga springs", "sayville",
    "scarsdale", "schenectady", "selden", "setauket", "shirley",
    "skaneateles", "sleepy hollow", "smithtown", "somers",
    "south hampton", "spring valley", "staten island", "stony brook",
    "suffern", "syosset", "syracuse",
    "tarrytown", "ticonderoga", "tonawanda", "troy", "tuckahoe",
    "utica",
    "valhalla", "valley stream", "victor",
    "wantagh", "wappingers falls", "warwick", "waterloo",
    "watertown", "watkins glen", "webster", "west babylon",
    "west hempstead", "west islip", "west seneca", "westbury",
    "white plains", "williamsville", "williston park", "woodbury",
    "woodmere", "yonkers", "yorktown heights",
  ],
  "PA": [
    "abington", "allentown", "ambler", "ardmore", "aston",
    "bala cynwyd", "bangor", "beaver", "beaver falls", "bellefonte",
    "bensalem", "berwick", "bethel park", "bethlehem", "bloomsburg",
    "blue bell", "boyertown", "bradford", "bristol", "broomall",
    "bryn mawr", "buckingham", "butler",
    "camp hill", "canonsburg", "carbondale", "carlisle", "carnegie",
    "chalfont", "chambersburg", "chester", "coatesville", "collegeville",
    "columbia", "conshohocken", "coraopolis", "cranberry township",
    "darby", "doylestown", "drexel hill", "dunmore",
    "easton", "east stroudsburg", "edinboro", "elizabethtown",
    "elkins park", "emmaus", "ephrata", "erie", "exton",
    "fairless hills", "flourtown", "folsom", "fort washington",
    "gettysburg", "glenolden", "glenshaw", "glenside", "greensburg",
    "grove city",
    "hamburg", "hanover", "harrisburg", "hatboro", "hatfield",
    "haverford", "havertown", "hazleton", "hermitage", "hershey",
    "horsham", "hummelstown", "huntingdon valley",
    "indiana", "irwin",
    "jenkintown", "johnstown",
    "kennett square", "king of prussia", "kingston", "kutztown",
    "lancaster", "lansdale", "lansdowne", "latrobe", "lebanon",
    "levittown", "lititz", "lock haven",
    "malvern", "manheim", "mckeesport", "meadville", "mechanicsburg",
    "media", "middletown", "millersville", "monroeville", "morrisville",
    "mount joy", "mount lebanon", "munhall", "murrysville",
    "narberth", "nazareth", "new castle", "new cumberland",
    "new hope", "new kensington", "newtown", "norristown",
    "north wales", "northampton",
    "oil city",
    "palmyra", "paoli", "perkasie", "philadelphia", "phoenixville",
    "pittsburgh", "plum", "plymouth meeting", "pottstown", "pottsville",
    "quakertown",
    "radnor", "reading", "red lion", "ridley park", "robesonia",
    "royersford",
    "scranton", "selinsgrove", "sharon", "shippensburg",
    "souderton", "spring house", "springfield", "state college",
    "stroudsburg", "sunbury", "swarthmore",
    "tamaqua", "telford", "trevose", "trooper",
    "uniontown", "upper darby",
    "warminster", "warren", "warrington", "washington",
    "wayne", "waynesboro", "west chester", "west grove",
    "west lawn", "west mifflin", "west reading", "whitehall",
    "wilkes-barre", "williamsport", "willow grove", "windber",
    "wyndmoor", "wynnewood", "wyomissing",
    "york", "york haven",
  ],
  "CT": [
    "ansonia", "avon", "berlin", "bethel", "bloomfield", "branford",
    "bridgeport", "bristol", "brookfield", "cheshire", "clinton",
    "colchester", "cos cob", "coventry", "cromwell",
    "danbury", "darien", "derby", "durham",
    "east haddam", "east hampton", "east hartford", "east haven",
    "east lyme", "ellington", "enfield", "essex",
    "fairfield", "farmington",
    "glastonbury", "greenwich", "groton", "guilford",
    "hamden", "hartford", "hebron",
    "jewett city",
    "kensington", "kent", "killingly",
    "ledyard", "litchfield",
    "madison", "manchester", "mansfield", "meriden", "middlebury",
    "middletown", "milford", "monroe", "montville", "mystic",
    "naugatuck", "new britain", "new canaan", "new fairfield",
    "new hartford", "new haven", "new london", "new milford",
    "newington", "newtown", "niantic", "norfolk", "north branford",
    "north haven", "northford", "norwalk", "norwich",
    "old lyme", "old saybrook", "orange", "oxford",
    "plainfield", "plainville", "plymouth", "pomfret", "portland",
    "prospect", "putnam",
    "redding", "ridgefield", "rocky hill",
    "seymour", "shelton", "simsbury", "somers", "south windsor",
    "southbury", "southington", "southport", "stafford springs",
    "stamford", "stonington", "storrs", "stratford", "suffield",
    "thomaston", "tolland", "torrington", "trumbull",
    "uncasville", "unionville",
    "vernon", "voluntown",
    "wallingford", "waterbury", "waterford", "watertown",
    "west hartford", "west haven", "westbrook", "weston", "westport",
    "wethersfield", "willimantic", "wilton", "winchester", "windham",
    "windsor", "windsor locks", "wolcott", "woodbridge", "woodbury",
  ],
  "MA": [
    "abington", "acton", "agawam", "amesbury", "amherst", "andover",
    "arlington", "ashland", "attleboro", "auburn", "avon",
    "barnstable", "bedford", "belmont", "beverly", "billerica",
    "boston", "bourne", "braintree", "bridgewater", "brockton",
    "brookline", "burlington",
    "cambridge", "canton", "chatham", "chelmsford", "chelsea",
    "chicopee", "clinton", "cohasset", "concord",
    "danvers", "dartmouth", "dedham", "deerfield", "dennis",
    "dracut", "duxbury",
    "east longmeadow", "easthampton", "easton",
    "everett",
    "fairhaven", "fall river", "falmouth", "fitchburg",
    "foxborough", "framingham", "franklin",
    "georgetown", "gloucester", "grafton", "greenfield",
    "hadley", "hanover", "harwich", "haverhill", "hingham",
    "holbrook", "holden", "holliston", "holyoke", "hopkinton",
    "hudson", "hull",
    "ipswich",
    "kingston",
    "lakeville", "lancaster", "lawrence", "leominster",
    "lexington", "lincoln", "littleton", "longmeadow",
    "lowell", "ludlow", "lunenburg", "lynn", "lynnfield",
    "malden", "mansfield", "marblehead", "marlborough",
    "marshfield", "mashpee", "mattapoisett", "maynard", "medfield",
    "medford", "medway", "melrose", "methuen", "middleborough",
    "milford", "millbury", "millis", "milton",
    "nantucket", "natick", "needham", "new bedford",
    "newburyport", "newton", "north adams", "north andover",
    "north attleborough", "north reading", "northampton",
    "northborough", "norton", "norwell", "norwood",
    "orleans", "oxford",
    "palmer", "peabody", "pembroke", "pittsfield", "plainville",
    "plymouth", "provincetown",
    "quincy",
    "randolph", "raynham", "reading", "rehoboth", "revere",
    "rockland", "rockport",
    "salem", "sandwich", "saugus", "scituate", "seekonk",
    "sharon", "shrewsbury", "somerset", "somerville",
    "south hadley", "southborough", "southbridge", "spencer",
    "springfield", "stoneham", "stoughton", "sturbridge",
    "sudbury", "swampscott", "swansea",
    "taunton", "tewksbury", "tyngsborough",
    "uxbridge",
    "wakefield", "walpole", "waltham", "ware", "wareham",
    "watertown", "wayland", "webster", "wellesley",
    "west bridgewater", "west springfield", "westborough",
    "westfield", "westford", "weston", "westport", "westwood",
    "weymouth", "whitman", "wilmington", "winchester",
    "winthrop", "woburn", "worcester", "wrentham",
    "yarmouth",
  ],
  "FL": [
    "altamonte springs", "apopka", "aventura",
    "boca raton", "bonita springs", "boynton beach", "bradenton",
    "brandon", "cape coral", "casselberry", "clearwater",
    "clermont", "cocoa", "cocoa beach", "coconut creek", "cooper city",
    "coral gables", "coral springs", "crestview",
    "dania beach", "davie", "daytona beach", "deerfield beach",
    "deland", "delray beach", "deltona", "destin", "dunedin",
    "edgewater", "estero", "eustis",
    "fernandina beach", "fleming island", "fort lauderdale",
    "fort myers", "fort pierce", "fort walton beach", "fruit cove",
    "gainesville", "green cove springs", "greenacres", "gulfport",
    "haines city", "hallandale beach", "hialeah", "hialeah gardens",
    "hollywood", "homestead",
    "immokalee", "indian rocks beach",
    "jacksonville", "jacksonville beach", "jensen beach",
    "jupiter", "key biscayne", "key largo", "key west",
    "kissimmee",
    "lake city", "lake mary", "lake wales", "lake worth",
    "lakeland", "lakewood ranch", "largo", "lauderdale lakes",
    "lauderhill", "leesburg", "lehigh acres", "longwood",
    "loxahatchee", "lutz",
    "marco island", "margate", "melbourne", "merritt island",
    "miami", "miami beach", "miami gardens", "miami lakes",
    "miramar", "mount dora",
    "naples", "navarre", "new port richey", "new smyrna beach",
    "niceville", "north fort myers", "north miami", "north miami beach",
    "north palm beach", "north port",
    "oakland park", "ocala", "ocoee", "oldsmar", "orange city",
    "orange park", "orlando", "ormond beach", "oviedo",
    "palatka", "palm bay", "palm beach", "palm beach gardens",
    "palm coast", "palm harbor", "palmetto bay", "panama city",
    "panama city beach", "pembroke pines", "pensacola",
    "pinecrest", "pinellas park", "plant city", "plantation",
    "pompano beach", "ponte vedra beach", "port charlotte",
    "port orange", "port saint lucie",
    "riverview", "riviera beach", "rockledge", "royal palm beach",
    "safety harbor", "saint augustine", "saint cloud",
    "saint petersburg", "sanford", "sanibel", "sarasota",
    "satellite beach", "sebastian", "seminole", "spring hill",
    "stuart", "sunrise", "sweetwater",
    "tallahassee", "tamarac", "tampa", "tarpon springs",
    "tavares", "temple terrace", "the villages", "titusville",
    "treasure island",
    "valrico", "venice", "vero beach",
    "wellington", "wesley chapel", "west melbourne",
    "west palm beach", "weston", "windermere", "winter garden",
    "winter haven", "winter park", "winter springs",
    "zephyrhills",
  ],
  "TX": [
    "abilene", "addison", "alamo", "alice", "allen", "amarillo",
    "arlington", "austin",
    "baytown", "beaumont", "bedford", "bellaire", "benbrook",
    "big spring", "boerne", "brownsville", "brownwood",
    "bryan", "burleson",
    "carrollton", "cedar hill", "cedar park", "channelview",
    "cibolo", "cleburne", "college station", "colleyville",
    "conroe", "coppell", "copperas cove", "corpus christi",
    "corsicana", "cypress",
    "dallas", "deer park", "del rio", "denton", "desoto",
    "donna", "duncanville",
    "eagle pass", "edinburg", "el paso", "ennis", "euless",
    "flower mound", "forney", "fort worth", "fredericksburg",
    "friendswood", "frisco",
    "galveston", "garland", "georgetown", "grand prairie",
    "grapevine", "greenville",
    "haltom city", "harker heights", "harlingen", "houston",
    "humble", "huntsville", "hurst",
    "irving",
    "jasper", "jersey village",
    "katy", "keller", "kerrville", "killeen", "kingsville",
    "kyle",
    "la marque", "lake jackson", "lancaster", "laredo",
    "league city", "leander", "levelland", "lewisville",
    "little elm", "longview", "lubbock", "lufkin",
    "mansfield", "marble falls", "mcallen", "mckinney",
    "mesquite", "midland", "mineral wells", "mission",
    "missouri city", "montgomery",
    "nacogdoches", "new braunfels", "north richland hills",
    "odessa", "orange",
    "palestine", "paris", "pasadena", "pearland", "pflugerville",
    "pharr", "plainview", "plano", "port arthur", "port lavaca",
    "portland",
    "richardson", "richmond", "rio grande city", "rockwall",
    "rosenberg", "round rock", "rowlett",
    "san angelo", "san antonio", "san benito", "san marcos",
    "schertz", "seguin", "sherman", "socorro", "spring",
    "stafford", "sugar land", "sulphur springs",
    "temple", "terrell", "texarkana", "texas city",
    "the colony", "the woodlands", "tomball", "tyler",
    "universal city", "uvalde",
    "victoria",
    "waco", "watauga", "waxahachie", "weatherford",
    "webster", "weslaco", "west university place", "wichita falls",
    "wylie",
  ],
  "CA": [
    "alameda", "alhambra", "anaheim", "antioch", "apple valley",
    "arcadia", "azusa",
    "bakersfield", "baldwin park", "beaumont", "bell",
    "bellflower", "belmont", "berkeley", "beverly hills",
    "brea", "brentwood", "buena park", "burbank", "burlingame",
    "camarillo", "campbell", "carlsbad", "carson", "cathedral city",
    "cerritos", "chico", "chino", "chino hills", "chula vista",
    "citrus heights", "claremont", "clovis", "colton",
    "compton", "concord", "corona", "costa mesa", "covina",
    "culver city", "cupertino", "cypress",
    "daly city", "dana point", "danville", "davis", "diamond bar",
    "downey", "dublin",
    "east palo alto", "el cajon", "el centro", "el cerrito",
    "el monte", "elk grove", "emeryville", "encinitas",
    "escondido", "eureka",
    "fairfield", "folsom", "fontana", "foster city",
    "fountain valley", "fremont", "fresno", "fullerton",
    "garden grove", "gardena", "gilroy", "glendale", "glendora",
    "goleta",
    "half moon bay", "hawthorne", "hayward", "hemet",
    "hercules", "hesperia", "highland", "hollister",
    "huntington beach", "huntington park",
    "indio", "inglewood", "irvine",
    "la habra", "la mesa", "la mirada", "la puente",
    "la quinta", "la verne", "laguna beach", "laguna hills",
    "laguna niguel", "lake elsinore", "lake forest", "lakewood",
    "lancaster", "livermore", "lodi", "lompoc",
    "long beach", "los altos", "los angeles", "los banos",
    "los gatos",
    "madera", "manhattan beach", "manteca", "martinez",
    "menifee", "menlo park", "merced", "milpitas", "mission viejo",
    "modesto", "monrovia", "montclair", "montebello",
    "monterey", "monterey park", "moorpark", "moreno valley",
    "morgan hill", "mountain view", "murrieta",
    "napa", "national city", "newark", "newport beach",
    "norco", "north hollywood", "northridge", "norwalk", "novato",
    "oakland", "oceanside", "ontario", "orange",
    "oxnard",
    "pacific grove", "palm desert", "palm springs",
    "palmdale", "palo alto", "palos verdes", "paradise",
    "paramount", "pasadena", "perris", "petaluma", "pico rivera",
    "pittsburg", "placentia", "pleasanton", "pomona",
    "porterville",
    "rancho cordova", "rancho cucamonga", "rancho palos verdes",
    "rancho santa margarita", "redding", "redlands",
    "redondo beach", "redwood city", "rialto", "richmond",
    "riverside", "rocklin", "rosemead", "roseville",
    "sacramento", "salinas", "san bernardino", "san bruno",
    "san carlos", "san clemente", "san diego", "san dimas",
    "san fernando", "san francisco", "san gabriel",
    "san jose", "san juan capistrano", "san leandro",
    "san luis obispo", "san marcos", "san mateo", "san pedro",
    "san rafael", "san ramon", "santa ana", "santa barbara",
    "santa clara", "santa clarita", "santa cruz", "santa maria",
    "santa monica", "santa rosa", "santee", "saratoga",
    "seal beach", "seaside", "simi valley", "south gate",
    "south pasadena", "south san francisco",
    "stockton", "studio city", "sunnyvale",
    "temecula", "temple city", "thousand oaks", "torrance",
    "tracy", "tulare", "turlock", "tustin",
    "union city", "upland",
    "vacaville", "vallejo", "ventura", "victorville", "visalia",
    "vista",
    "walnut", "walnut creek", "west covina", "west hollywood",
    "west sacramento", "westlake village", "westminster",
    "whittier", "woodland", "woodland hills",
    "yorba linda", "yuba city",
  ],
  "IL": [
    "addison", "algonquin", "alsip", "alton", "arlington heights",
    "aurora", "barrington", "bartlett", "batavia", "belleville",
    "belvidere", "bensenville", "berwyn", "bloomingdale",
    "bloomington", "blue island", "bolingbrook", "buffalo grove",
    "burbank", "burr ridge",
    "calumet city", "carbondale", "carol stream", "carpentersville",
    "champaign", "charleston", "chicago", "chicago heights",
    "cicero", "collinsville", "countryside", "crest hill",
    "crystal lake",
    "danville", "darien", "decatur", "deerfield",
    "des plaines", "dekalb", "dolton", "downers grove",
    "east peoria", "east saint louis", "edwardsville",
    "effingham", "elgin", "elk grove village", "elmhurst",
    "elmwood park", "evanston",
    "flossmoor", "freeport",
    "galena", "galesburg", "geneva", "glen carbon", "glen ellyn",
    "glendale heights", "glenview", "granite city", "grayslake",
    "gurnee",
    "hanover park", "harvey", "hazel crest", "herrin",
    "highland park", "hinsdale", "hoffman estates", "homer glen",
    "homewood",
    "itasca",
    "jacksonville", "joliet",
    "kankakee", "kenilworth",
    "la grange", "la salle", "lake bluff", "lake forest",
    "lake in the hills", "lake zurich", "lansing", "lemont",
    "libertyville", "lincolnshire", "lincolnwood", "lisle",
    "lockport", "lombard",
    "macomb", "marengo", "matteson", "mattoon", "maywood",
    "mchenry", "melrose park", "midlothian", "mokena", "moline",
    "montgomery", "morton", "morton grove", "mount prospect",
    "mundelein",
    "naperville", "new lenox", "niles", "normal", "north aurora",
    "north chicago", "northbrook", "northfield",
    "o'fallon", "oak brook", "oak forest", "oak lawn",
    "oak park", "orland park", "oswego",
    "palatine", "palos heights", "palos hills", "park forest",
    "park ridge", "pekin", "peoria", "plainfield",
    "quincy",
    "river forest", "rock falls", "rock island", "rockford",
    "rolling meadows", "romeoville", "roselle", "round lake",
    "saint charles", "schaumburg", "shorewood", "skokie",
    "south elgin", "south holland", "springfield", "streamwood",
    "sycamore",
    "tinley park",
    "urbana",
    "vernon hills",
    "waukegan", "west chicago", "westchester", "westmont",
    "wheaton", "wheeling", "wilmette", "winnetka", "wood dale",
    "woodridge", "woodstock",
    "yorkville",
    "zion",
  ],
  "OH": [
    "akron", "alliance", "amherst", "ashland", "ashtabula",
    "athens", "aurora", "avon", "avon lake",
    "barberton", "bay village", "beachwood", "beavercreek",
    "bedford", "bellefontaine", "berea", "boardman",
    "bowling green", "brecksville", "broadview heights",
    "brook park", "brooklyn", "brunswick", "bucyrus",
    "cambridge", "campbell", "canal fulton", "canton",
    "centerville", "chardon", "chillicothe", "cincinnati",
    "circleville", "cleveland", "cleveland heights",
    "columbus", "conneaut", "coshocton", "cuyahoga falls",
    "dayton", "defiance", "delaware", "dover", "dublin",
    "east cleveland", "east liverpool", "eaton", "elyria",
    "euclid",
    "fairborn", "fairfield", "fairlawn", "findlay",
    "fostoria", "fremont",
    "gahanna", "galion", "garfield heights", "girard",
    "green", "greenville", "grove city",
    "hamilton", "heath", "hilliard", "huber heights",
    "hudson", "huron",
    "independence", "ironton",
    "jackson", "johnstown",
    "kent", "kettering",
    "lakewood", "lancaster", "lebanon", "lima",
    "logan", "lorain", "loveland", "lyndhurst",
    "macedonia", "mansfield", "maple heights", "marietta",
    "marion", "marysville", "mason", "massillon",
    "maumee", "mayfield heights", "medina", "mentor",
    "miamisburg", "middleburg heights", "middletown",
    "milford", "minerva", "minster", "mount vernon",
    "napoleon", "new albany", "new philadelphia",
    "newark", "niles", "north canton", "north olmsted",
    "north ridgeville", "north royalton", "northfield", "norwalk",
    "norwood",
    "oberlin", "olmsted falls", "oregon", "orrville", "oxford",
    "painesville", "parma", "pataskala", "perrysburg",
    "pickerington", "piqua", "powell",
    "ravenna", "reynoldsburg", "richmond heights",
    "rocky river", "rossford",
    "saint clairsville", "salem", "sandusky", "sharonville",
    "shaker heights", "shelby", "sidney", "solon",
    "south euclid", "springboro", "springfield",
    "steubenville", "stow", "streetsboro", "strongsville",
    "sylvania",
    "tallmadge", "tiffin", "toledo", "trotwood", "troy",
    "twinsburg",
    "university heights", "upper arlington",
    "van wert", "vandalia", "vermilion",
    "wadsworth", "wapakoneta", "warren", "warrensville heights",
    "westerville", "westlake", "whitehall", "wickliffe",
    "willoughby", "wilmington", "wooster", "worthington",
    "xenia",
    "youngstown", "zanesville",
  ],
  "GA": [
    "acworth", "albany", "alpharetta", "americus", "athens",
    "atlanta", "augusta", "austell",
    "bainbridge", "brunswick", "buford",
    "cairo", "calhoun", "canton", "carrollton", "cartersville",
    "cedartown", "chamblee", "clarkston", "college park",
    "columbus", "conyers", "cordele", "covington", "cumming",
    "dahlonega", "dallas", "dalton", "dacula", "dawsonville",
    "decatur", "doraville", "douglas", "douglasville", "dublin",
    "duluth", "dunwoody",
    "east point",
    "fayetteville", "flowery branch", "forest park",
    "fort oglethorpe",
    "gainesville", "griffin",
    "hapeville", "hinesville", "hiram",
    "johns creek", "jonesboro",
    "kennesaw",
    "lagrange", "lawrenceville", "lilburn", "lithia springs",
    "lithonia", "loganville",
    "mableton", "macon", "madison", "marietta", "martinez",
    "mcdonough", "milledgeville", "monroe", "moultrie",
    "newnan", "norcross",
    "peachtree city", "perry", "pooler", "powder springs",
    "richmond hill", "rincon", "rome", "roswell",
    "sandy springs", "savannah", "smyrna", "snellville",
    "statesboro", "stockbridge", "stone mountain", "sugar hill",
    "suwanee",
    "thomasville", "tifton", "tucker", "tybee island",
    "union city",
    "valdosta", "vidalia", "villa rica",
    "warner robins", "waycross", "woodstock",
  ],
  "NC": [
    "apex", "archdale", "asheboro", "asheville",
    "boone", "brevard", "burlington",
    "cary", "chapel hill", "charlotte", "clemmons", "concord",
    "cornelius", "davidson", "durham",
    "eden", "elizabeth city",
    "fayetteville", "forest city", "fuquay-varina",
    "garner", "gastonia", "goldsboro", "graham", "greensboro",
    "greenville",
    "havelock", "hendersonville", "hickory", "high point",
    "holly springs", "hope mills", "huntersville",
    "indian trail",
    "jacksonville",
    "kannapolis", "kernersville", "king", "kinston", "kitty hawk",
    "knightdale",
    "laurinburg", "leland", "lenoir", "lexington", "lumberton",
    "matthews", "mint hill", "monroe", "mooresville",
    "morganton", "morrisville", "mount airy", "mount holly",
    "murfreesboro",
    "new bern",
    "outer banks",
    "pinehurst", "pineville", "pisgah forest",
    "raleigh", "reidsville", "roanoke rapids", "rocky mount",
    "roxboro",
    "salisbury", "sanford", "shelby", "smithfield",
    "southern pines", "stallings", "statesville",
    "thomasville",
    "wake forest", "waxhaw", "waynesville", "weddington",
    "wendell", "whispering pines", "whiteville",
    "wilmington", "wilson", "winston-salem", "winterville",
    "zebulon",
  ],
  "VA": [
    "abingdon", "alexandria", "annandale", "arlington", "ashburn",
    "bedford", "blacksburg", "bristol", "burke",
    "centreville", "chantilly", "charlottesville", "chesapeake",
    "christiansburg", "colonial heights", "covington", "culpeper",
    "dale city", "danville", "dumfries",
    "emporia",
    "fairfax", "falls church", "farmville", "fishersville",
    "forest", "fort hunt", "fredericksburg", "front royal",
    "gainesville", "glen allen", "gloucester",
    "hampton", "harrisonburg", "haymarket", "herndon",
    "hopewell",
    "lake ridge", "leesburg", "lexington", "lorton",
    "lynchburg",
    "manassas", "martinsville", "mcclean", "mclean",
    "mechanicsville", "midlothian",
    "newport news", "norfolk",
    "oakton",
    "poquoson", "portsmouth", "pulaski",
    "radford", "reston", "richmond", "roanoke",
    "salem", "south boston", "springfield", "stafford",
    "staunton", "sterling", "suffolk",
    "vienna", "virginia beach",
    "warrenton", "waynesboro", "williamsburg",
    "winchester", "woodbridge", "wytheville",
    "yorktown",
  ],
};

const townToStateCache: Map<string, string[]> | null = null;

let _townIndex: Map<string, string[]> | null = null;

function getTownIndex(): Map<string, string[]> {
  if (_townIndex) return _townIndex;
  _townIndex = new Map();
  for (const [stateAbbr, towns] of Object.entries(TOWNS_BY_STATE)) {
    for (const town of towns) {
      const key = town.toLowerCase();
      const existing = _townIndex.get(key);
      if (existing) {
        existing.push(stateAbbr);
      } else {
        _townIndex.set(key, [stateAbbr]);
      }
    }
  }
  return _townIndex;
}

export function resolveStateAbbreviation(input: string): string {
  const trimmed = input.trim();
  const upper = trimmed.toUpperCase();
  if (STATE_ABBREVIATIONS[upper]) return upper;
  const lower = trimmed.toLowerCase();
  if (STATE_NAME_TO_ABBR[lower]) return STATE_NAME_TO_ABBR[lower];
  return "";
}

export function normalizeStateName(input: string): string {
  const abbr = resolveStateAbbreviation(input);
  if (abbr && STATE_ABBREVIATIONS[abbr]) return STATE_ABBREVIATIONS[abbr].toLowerCase();
  return input.trim().toLowerCase();
}

function expandAbbreviations(name: string): string[] {
  const abbrevMap: Record<string, string> = {
    "mt": "mount", "mt.": "mount",
    "st": "saint", "st.": "saint",
    "ft": "fort", "ft.": "fort",
    "pt": "point", "pt.": "point",
    "n": "north", "n.": "north",
    "s": "south", "s.": "south",
    "e": "east", "e.": "east",
    "w": "west", "w.": "west",
  };
  const reverseMap: Record<string, string[]> = {
    "mount": ["mt", "mt."], "saint": ["st", "st."], "fort": ["ft", "ft."],
    "point": ["pt", "pt."], "north": ["n", "n."], "south": ["s", "s."],
    "east": ["e", "e."], "west": ["w", "w."],
  };

  const variants: string[] = [name];
  const words = name.split(/\s+/);

  if (words.length >= 2) {
    const first = words[0];
    const rest = words.slice(1).join(" ");
    if (abbrevMap[first]) {
      variants.push(`${abbrevMap[first]} ${rest}`);
    }
    if (reverseMap[first]) {
      for (const abbr of reverseMap[first]) {
        variants.push(`${abbr} ${rest}`);
      }
    }
  }

  return variants;
}

function normalizeTownName(name: string): string[] {
  const key = name.trim().toLowerCase();
  const variants = new Set<string>();
  variants.add(key);

  const prefixes = ["city of ", "township of ", "borough of ", "village of ", "town of "];
  for (const prefix of prefixes) {
    if (key.startsWith(prefix)) {
      variants.add(key.slice(prefix.length).trim());
    }
  }

  const suffixes = [" township", " twp", " borough", " boro", " village", " city", " town", " county"];
  for (const suffix of suffixes) {
    if (key.endsWith(suffix)) {
      variants.add(key.slice(0, -suffix.length).trim());
    }
  }

  if (key.startsWith("mt ")) variants.add("mount " + key.slice(3));
  if (key.startsWith("mount ")) variants.add("mt " + key.slice(6));
  if (key.startsWith("st ")) variants.add("saint " + key.slice(3));
  if (key.startsWith("saint ")) variants.add("st " + key.slice(6));
  if (key.startsWith("ft ")) variants.add("fort " + key.slice(3));
  if (key.startsWith("fort ")) variants.add("ft " + key.slice(5));

  if (key.includes(" ")) {
    variants.add(key.replace(/ /g, "-"));
  }
  if (key.includes("-")) {
    variants.add(key.replace(/-/g, " "));
  }

  return Array.from(variants);
}

export function lookupTownStates(town: string): string[] {
  const index = getTownIndex();
  const baseVariants = normalizeTownName(town);
  const allStates = new Map<string, boolean>();

  for (const v of baseVariants) {
    const result = index.get(v);
    if (result) result.forEach(s => allStates.set(s, true));
  }

  const suffixes = [" township", " twp", " borough", " boro", " village", " city", " town"];
  const seen = new Map<string, boolean>();
  const allKeys: string[] = [];

  for (const v of baseVariants) {
    const expanded = expandAbbreviations(v);
    for (const e of expanded) {
      if (!seen.has(e)) { seen.set(e, true); allKeys.push(e); }
      for (const suffix of suffixes) {
        const k = e + suffix;
        if (!seen.has(k)) { seen.set(k, true); allKeys.push(k); }
      }
    }
  }

  for (const k of allKeys) {
    const result = index.get(k);
    if (result) result.forEach(s => allStates.set(s, true));
  }

  return Array.from(allStates.keys());
}

export function isTownInState(town: string, stateAbbr: string): boolean {
  const states = lookupTownStates(town);
  return states.includes(stateAbbr.toUpperCase());
}

const AREA_CODE_TO_STATE: Record<string, string[]> = {
  "201": ["NJ"], "551": ["NJ"], "609": ["NJ"], "640": ["NJ"], "732": ["NJ"],
  "848": ["NJ"], "856": ["NJ"], "862": ["NJ"], "908": ["NJ"], "973": ["NJ"],
  "212": ["NY"], "315": ["NY"], "332": ["NY"], "347": ["NY"], "516": ["NY"],
  "518": ["NY"], "585": ["NY"], "607": ["NY"], "631": ["NY"], "646": ["NY"],
  "680": ["NY"], "716": ["NY"], "718": ["NY"], "838": ["NY"], "845": ["NY"],
  "914": ["NY"], "917": ["NY"], "929": ["NY"], "934": ["NY"],
  "215": ["PA"], "223": ["PA"], "267": ["PA"], "272": ["PA"], "412": ["PA"],
  "445": ["PA"], "484": ["PA"], "570": ["PA"], "582": ["PA"], "610": ["PA"],
  "717": ["PA"], "724": ["PA"], "814": ["PA"], "835": ["PA"], "878": ["PA"],
  "203": ["CT"], "475": ["CT"], "860": ["CT"], "959": ["CT"],
  "339": ["MA"], "351": ["MA"], "413": ["MA"], "508": ["MA"], "617": ["MA"],
  "774": ["MA"], "781": ["MA"], "857": ["MA"], "978": ["MA"],
  "239": ["FL"], "305": ["FL"], "321": ["FL"], "352": ["FL"], "386": ["FL"],
  "407": ["FL"], "561": ["FL"], "689": ["FL"], "727": ["FL"], "754": ["FL"],
  "772": ["FL"], "786": ["FL"], "813": ["FL"], "850": ["FL"], "863": ["FL"],
  "904": ["FL"], "941": ["FL"], "954": ["FL"],
  "210": ["TX"], "214": ["TX"], "254": ["TX"], "281": ["TX"], "325": ["TX"],
  "346": ["TX"], "361": ["TX"], "409": ["TX"], "430": ["TX"], "432": ["TX"],
  "469": ["TX"], "512": ["TX"], "682": ["TX"], "713": ["TX"], "726": ["TX"],
  "737": ["TX"], "806": ["TX"], "817": ["TX"], "830": ["TX"], "832": ["TX"],
  "903": ["TX"], "915": ["TX"], "936": ["TX"], "940": ["TX"], "956": ["TX"],
  "972": ["TX"], "979": ["TX"],
  "209": ["CA"], "213": ["CA"], "310": ["CA"], "323": ["CA"], "341": ["CA"],
  "408": ["CA"], "415": ["CA"], "424": ["CA"], "442": ["CA"], "510": ["CA"],
  "530": ["CA"], "559": ["CA"], "562": ["CA"], "619": ["CA"], "626": ["CA"],
  "628": ["CA"], "650": ["CA"], "657": ["CA"], "661": ["CA"], "669": ["CA"],
  "707": ["CA"], "714": ["CA"], "747": ["CA"], "760": ["CA"], "805": ["CA"],
  "818": ["CA"], "831": ["CA"], "858": ["CA"], "909": ["CA"], "916": ["CA"],
  "925": ["CA"], "949": ["CA"], "951": ["CA"],
  "217": ["IL"], "224": ["IL"], "309": ["IL"], "312": ["IL"], "331": ["IL"],
  "618": ["IL"], "630": ["IL"], "708": ["IL"], "773": ["IL"], "779": ["IL"],
  "815": ["IL"], "847": ["IL"], "872": ["IL"],
  "216": ["OH"], "220": ["OH"], "234": ["OH"], "326": ["OH"], "330": ["OH"],
  "380": ["OH"], "419": ["OH"], "440": ["OH"], "513": ["OH"], "567": ["OH"],
  "614": ["OH"], "740": ["OH"], "937": ["OH"],
  "229": ["GA"], "404": ["GA"], "470": ["GA"], "478": ["GA"], "678": ["GA"],
  "706": ["GA"], "762": ["GA"], "770": ["GA"], "912": ["GA"], "943": ["GA"],
  "252": ["NC"], "336": ["NC"], "704": ["NC"], "743": ["NC"], "828": ["NC"],
  "910": ["NC"], "919": ["NC"], "980": ["NC"], "984": ["NC"],
  "276": ["VA"], "434": ["VA"], "540": ["VA"], "571": ["VA"], "703": ["VA"],
  "757": ["VA"], "804": ["VA"],
};

export function getStateFromAreaCode(phone: string): string[] {
  const digits = phone.replace(/\D/g, "");
  let areaCode = "";
  if (digits.length === 10) areaCode = digits.substring(0, 3);
  else if (digits.length === 11 && digits.startsWith("1")) areaCode = digits.substring(1, 4);
  if (areaCode && AREA_CODE_TO_STATE[areaCode]) {
    return AREA_CODE_TO_STATE[areaCode];
  }
  return [];
}

const ZIP_PREFIX_TO_STATE: Record<string, string> = {
  "07": "NJ", "08": "NJ",
  "10": "NY", "11": "NY", "12": "NY", "13": "NY", "14": "NY",
  "15": "PA", "16": "PA", "17": "PA", "18": "PA", "19": "PA",
  "06": "CT",
  "01": "MA", "02": "MA",
  "32": "FL", "33": "FL", "34": "FL",
  "75": "TX", "76": "TX", "77": "TX", "78": "TX", "79": "TX",
  "90": "CA", "91": "CA", "92": "CA", "93": "CA", "94": "CA", "95": "CA", "96": "CA",
  "60": "IL", "61": "IL", "62": "IL",
  "43": "OH", "44": "OH", "45": "OH",
  "30": "GA", "31": "GA", "39": "GA",
  "27": "NC", "28": "NC",
  "20": "VA", "22": "VA", "23": "VA", "24": "VA",
};

export function getStateFromZipCode(zip: string): string[] {
  let digits = zip.replace(/\D/g, "");
  if (digits.length === 4) {
    digits = "0" + digits;
  }
  if (digits.length >= 2) {
    const prefix = digits.substring(0, 2);
    if (ZIP_PREFIX_TO_STATE[prefix]) {
      return [ZIP_PREFIX_TO_STATE[prefix]];
    }
  }
  return [];
}

export function statesMatch(a: string, b: string): boolean {
  const normA = normalizeStateName(a);
  const normB = normalizeStateName(b);
  if (normA === normB) return true;
  const abbrA = resolveStateAbbreviation(a);
  const abbrB = resolveStateAbbreviation(b);
  if (abbrA && abbrB && abbrA === abbrB) return true;
  return false;
}
