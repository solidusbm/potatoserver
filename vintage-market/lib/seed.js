// Demo data.
//
// Store details are the real ones (public listings, chamber directories, Yelp).
// Dealers and inventory are invented but shaped like a real Hill Country booth
// mall: a long tail of $18-$60 smalls that move fast, a handful of $400-$2,400
// furniture pieces that carry the month, and a couple of dealers who have not
// opted into online selling -- because some always haven't.

import { open, run, get, setSetting, tx } from './db.js';

const LOCATIONS = [
  {
    slug: 'kerrville',
    name: 'East End Vintage Market',
    street: '1712 Water St',
    city: 'Kerrville',
    zip: '78028',
    phone: '(830) 955-5882',
    lat: 30.0421, lng: -99.1263,
    hours: {
      Monday: 'Closed', Tuesday: '10am – 5pm', Wednesday: '10am – 5pm',
      Thursday: '10am – 5pm', Friday: '10am – 5pm', Saturday: '10am – 5pm',
      Sunday: '12pm – 4pm'
    },
    pickup_instructions:
      'Park in the lot off Water Street, across from the River Trail Cottages. ' +
      'Come to the front counter with your order number — we hold pickups behind the register. ' +
      'Bring help or a truck for furniture; we can load but we do not deliver from this location.'
  },
  {
    slug: 'comfort',
    name: 'Vintage Comfort',
    street: '402 Seventh St',
    city: 'Comfort',
    zip: '78013',
    phone: '(830) 995-2846',
    lat: 29.9686, lng: -98.9053,
    hours: {
      Monday: 'Closed', Tuesday: '10am – 5pm', Wednesday: '10am – 5pm',
      Thursday: '10am – 5pm', Friday: '10am – 5pm', Saturday: '10am – 5pm',
      Sunday: '12pm – 4pm'
    },
    pickup_instructions:
      'Two blocks off High Street — street parking out front. ' +
      'Ask at the counter for your order number. If you are making a day of the High Street shops, ' +
      'we are happy to hold your pieces until closing so you are not carrying them around.'
  }
];

const DEALERS = [
  ['D01', 'Hollis & Wren',            'kerrville', '1',   90, 1],
  ['D02', 'Guadalupe Trading Co.',    'kerrville', '3',   88, 1],
  ['D03', 'Marguerite Voss',          'kerrville', '4',   90, 1],
  ['D04', 'The Tin Barn',             'kerrville', '6',   85, 1],
  ['D05', 'Ada Lee Home',             'kerrville', '7',   90, 1],
  ['D06', 'Schreiner Salvage',        'kerrville', '9',   88, 1],
  ['D07', 'Nella Fontaine',           'kerrville', '11',  90, 0], // in-store only
  ['D08', 'Two Rivers Vintage',       'kerrville', '12',  90, 1],
  ['D09', 'Cypress & Cane',           'kerrville', '14',  85, 1],
  ['D10', 'Bess Holloway',            'kerrville', '15',  90, 1],
  ['D11', 'Old Ingram Provisions',    'kerrville', '17',  88, 1],
  ['D12', 'Junction Mercantile',      'kerrville', '18',  90, 1],
  ['D13', 'Wilhelmina Kraus',         'kerrville', '20',  90, 1],
  ['D14', 'Hill & Hollow',            'kerrville', '22',  85, 1],
  ['C01', 'Faltin House Antiques',    'comfort',   'A',   90, 1],
  ['C02', 'Ingenhuett Finds',         'comfort',   'B',   88, 1],
  ['C03', 'Meyer Bridge Goods',       'comfort',   'C',   90, 1],
  ['C04', 'The German Room',          'comfort',   'D',   90, 0], // in-store only
  ['C05', 'Cypress Creek Collective', 'comfort',   'E',   85, 1],
  ['C06', 'Hattie & Sons',            'comfort',   'F',   90, 1],
  ['C07', 'Seventh Street Salvage',   'comfort',   'G',   88, 1],
  ['C08', 'Perle Gessner',            'comfort',   'H',   90, 1]
];

// [title, category, era, price, condition, dimensions, materials, oversized, dealer, description, tags]
const ITEMS = [
  ['Walnut Eastlake Side Table', 'Furniture', '1880s', 385, 'Very good — original finish, one repaired joint', '28"H × 22"W × 22"D', 'American black walnut', 1, 'D01',
   'Incised Eastlake detailing on all four legs and a single dovetailed drawer that still runs true. The top has the kind of soft, uneven patina you only get from a century of lamps and coffee cups. Structurally sound — we sat on it, which we do not recommend, but it held.', ['eastlake', 'victorian', 'side table']],

  ['Pair of Brass Candlestick Lamps', 'Lighting', '1940s', 165, 'Good — rewired 2024', '19"H to socket', 'Solid brass, new cloth cord', 0, 'D05',
   'Rewired this spring with cloth-covered cord and new sockets, so these are ready to plug in rather than ready to worry about. Unlacquered brass with an honest, uneven tarnish. Shades not included — they take a 6" clip-on.', ['brass', 'pair', 'rewired']],

  ['Blue Willow Transferware Platter', 'Glassware', 'c. 1910', 68, 'Excellent — no chips or hairlines', '16" × 13"', 'English ironstone', 0, 'D03',
   'Deep cobalt transfer, unmarked on the reverse as a lot of the period export ware is. Held up to a strong light with no hairlines. Big enough to actually serve a turkey on.', ['blue willow', 'transferware', 'serving']],

  ['Cast Iron Corn Stick Pan', 'Kitchenware', '1930s', 42, 'Good — seasoned, light surface rust on reverse', '12" × 5"', 'Cast iron', 0, 'D11',
   'Seven-ear pattern, unmarked, probably Wagner-adjacent. The cooking surface is smooth and well seasoned. A ten-minute scrub on the back would take the surface rust off entirely, but we left it for you.', ['cast iron', 'cornbread', 'griswold-style']],

  ['Hand-Stitched Nine Patch Quilt', 'Textiles', '1930s', 245, 'Very good — two small repairs, no holes', '76" × 82"', 'Cotton, hand-quilted', 0, 'D10',
   'Feed sack cottons in soft pinks and shirting prints, hand-quilted at about eight stitches to the inch. Two neat period repairs along one edge that we would call provenance rather than damage. Washed and stored flat.', ['quilt', 'feedsack', 'handmade']],

  ['Oak Hoosier Cabinet', 'Furniture', '1920s', 1450, 'Very good — original hardware, flour sifter intact', '71"H × 41"W × 26"D', 'Quartersawn oak, porcelain top', 1, 'D06',
   'The whole thing: original porcelain worktop that pulls out, intact flour sifter, spice rack, and every original latch. Somebody in the 60s painted the interior shelves a pale green and we would leave it. This is a substantial piece — bring two people and a truck.', ['hoosier', 'oak', 'kitchen', 'statement piece']],

  ['Mid-Century Teak Magazine Rack', 'Furniture', '1960s', 128, 'Good — refinished top', '18"H × 20"W × 12"D', 'Teak', 0, 'D14',
   'Danish-influenced but likely American-made. The top was refinished at some point, slightly lighter than the rest, which honestly reads as intentional. Splayed legs, clean lines, no wobble.', ['midcentury', 'teak', 'danish modern']],

  ['Set of Six Jadeite Mugs', 'Glassware', '1950s', 96, 'Excellent — no chips, minimal utensil marks', '3.5"H each', 'Fire-King jadeite', 0, 'D03',
   'All six are Fire-King marked and match in colour, which is harder to find than it sounds — jadeite drifts between batches. Very light utensil marking on two of them, nothing you would notice on a shelf.', ['jadeite', 'fire-king', 'set of six']],

  ['Framed Botanical Engravings, Set of Four', 'Art', 'c. 1890', 320, 'Very good — later frames', '14" × 18" each framed', 'Hand-coloured engraving, oak frames', 0, 'D01',
   'Four hand-coloured plates, likely pulled from a period botanical volume, framed in the 1970s in simple oak. The colouring is original, not later-applied. They hang as a block beautifully.', ['botanical', 'set of four', 'gallery wall']],

  ['Stoneware Crock, 4 Gallon', 'Pottery', 'c. 1900', 185, 'Good — one rim chip, no cracks', '14"H × 12" dia.', 'Salt-glazed stoneware', 0, 'D04',
   'Cobalt "4" hand-brushed at the shoulder. One shallow chip on the rim that does not go through. Rings clean when you tap it, which is the test that matters. These make excellent umbrella stands and excellent crocks.', ['crock', 'stoneware', 'primitive']],

  ['Bakelite Bangle Bracelets, Lot of Five', 'Jewelry', '1930s', 210, 'Excellent', 'Various, 2.5" interior', 'Bakelite', 0, 'D13',
   'Butterscotch, apple juice, two marbled greens and a carved red. All five pass a hot-water test. Sold as a lot — they stack, which is how they were worn.', ['bakelite', 'bangles', 'lot']],

  ['Ranch Oak Armchair', 'Furniture', '1950s', 425, 'Good — original vinyl, some wear', '34"H × 28"W × 30"D', 'Solid oak, vinyl upholstery', 1, 'D09',
   'A. Brandt Ranch Oak, the real thing, with the branded mark under the seat rail. Original tan vinyl with honest wear on the arms. Enormously comfortable and enormously heavy.', ['ranch oak', 'texas', 'brandt']],

  ['Copper Jelly Pan', 'Kitchenware', 'c. 1920', 145, 'Good — retinned interior', '13" dia. × 6"H', 'Copper, iron handles', 0, 'D11',
   'Heavy French-style pan with hand-forged iron handles. The interior has been retinned at some point and is in usable shape. Weighs more than you expect.', ['copper', 'french', 'kitchen']],

  ['Wooden Grain Sieve', 'Decor', 'c. 1910', 78, 'Good — honest wear', '20" dia.', 'Bentwood, wire mesh', 0, 'D04',
   'Bentwood rim with the original tacked wire mesh, mostly intact. Hangs on a wall as well as anything we have had. The wear pattern on one edge is where a thumb went for thirty years.', ['primitive', 'farmhouse', 'wall decor']],

  ['Seth Thomas Mantel Clock', 'Decor', 'c. 1905', 340, 'Good — running, keeps time', '11"H × 16"W × 6"D', 'Mahogany case, brass movement', 0, 'D02',
   'Adamantine finish over mahogany, gilt columns, and — the important part — it runs. Wound it Tuesday, still keeping time Friday. Pendulum and key included. Chimes on the half hour.', ['clock', 'seth thomas', 'working']],

  ['Persian Hamadan Runner', 'Rugs', 'c. 1940', 680, 'Good — even low pile, secure ends', '3\'2" × 9\'8"', 'Hand-knotted wool', 1, 'C01',
   'Hand-knotted, all wool on cotton foundation, with the geometric medallion repeat typical of Hamadan village work. Pile is low and even — this rug was walked on, properly, for eighty years. Ends and edges are secure.', ['persian', 'runner', 'wool', 'hand-knotted']],

  ['German Enamel Coffee Pot', 'Kitchenware', '1920s', 88, 'Good — small chip at spout', '10"H', 'Enamelled steel', 0, 'C04',
   'Speckled grey-blue graniteware with a hinged lid. One chip at the spout edge, otherwise sound. Very much in keeping with Comfort\'s German settlement history, which is why it lives in this booth.', ['graniteware', 'enamelware', 'german']],

  ['Pine Blanket Chest', 'Furniture', 'c. 1890', 595, 'Very good — original hardware', '22"H × 42"W × 19"D', 'Southern yellow pine', 1, 'C03',
   'Six-board construction with cut nails and the original strap hinges. Traces of the original red wash inside the lid. The kind of piece that ends up at the foot of a bed and stays there for another century.', ['blanket chest', 'primitive', 'pine', 'statement piece']],

  ['Milk Glass Hobnail Vases, Pair', 'Glassware', '1950s', 54, 'Excellent', '8"H each', 'Fenton milk glass', 0, 'C06',
   'Matched pair with ruffled rims, both unmarked as most Fenton hobnail of the period is. No chips on any of the hobs, which is the thing to check.', ['milk glass', 'fenton', 'hobnail', 'pair']],

  ['Vintage Texas Highway Map Collection', 'Books', '1950s–60s', 46, 'Good — folded, light edge wear', 'Various', 'Paper', 0, 'C02',
   'Eleven Humble Oil and Texaco state maps, all Texas, spanning about fifteen years. Fold lines are clean and the colour is strong. Several show routes that no longer exist.', ['ephemera', 'texas', 'maps', 'paper']],

  ['Cane Seat Ladderback Chairs, Set of Four', 'Furniture', 'c. 1900', 480, 'Good — one seat needs re-caning', '40"H seat 18"', 'Maple, cane', 1, 'C05',
   'Four matched chairs, three with sound cane seats and one that needs redoing — we priced the set accordingly. Re-caning runs about $90 locally and we can point you to someone.', ['ladderback', 'set of four', 'dining']],

  ['Brass Student Lamp', 'Lighting', 'c. 1900', 275, 'Very good — electrified, new shade', '21"H', 'Brass, milk glass shade', 0, 'C07',
   'Converted from oil to electric long ago and rewired by us this year. The counterweight arm still adjusts smoothly. New milk glass shade — the original would have been green, if you want to hunt one.', ['student lamp', 'brass', 'rewired']],

  ['Hand-Forged Iron Trivet', 'Hardware', 'c. 1880', 34, 'Good', '9" × 6"', 'Wrought iron', 0, 'C07',
   'Blacksmith-made, asymmetric in the way hand-forged work is. Heavy enough to be genuinely useful under a Dutch oven.', ['blacksmith', 'wrought iron', 'primitive']],

  ['Depression Glass Pink Sherbets, Set of Eight', 'Glassware', '1930s', 72, 'Very good — one with minor rim flea bite', '3"H each', 'Pink depression glass', 0, 'D03',
   'Eight in the Cherry Blossom pattern. One has a flea bite on the rim you can feel but barely see. Pink depression glass in a set of eight is genuinely hard to assemble now.', ['depression glass', 'pink', 'set of eight']],

  ['Oak Barrister Bookcase, Three Stack', 'Furniture', '1910s', 875, 'Very good — glass all original', '48"H × 34"W × 12"D', 'Quartersawn oak, glass', 1, 'D01',
   'Three stacking sections plus top and base, all original wavy glass, all original hardware. The kind of thing people put in offices when offices had furniture. Sections lift apart for transport, which helps.', ['barrister', 'bookcase', 'oak', 'statement piece']],

  ['Wool Camp Blanket', 'Textiles', '1940s', 115, 'Good — one small moth repair', '66" × 84"', 'Wool', 0, 'D10',
   'Heavy grey wool with a wide cream stripe at each end. One neatly darned moth repair near a corner. Cleaned and stored. Weighs about what you would want a blanket to weigh.', ['wool blanket', 'camp', 'grey']],

  ['Set of Three Nesting Suitcases', 'Decor', '1930s', 158, 'Good — honest travel wear', 'Largest 26"', 'Leather-bound, brass latches', 0, 'D08',
   'All three latch and hold. Original luggage labels on two of them, which is most of the charm. Stacked, they make a passable side table.', ['luggage', 'stacked', 'travel']],

  ['Pyrex Butterprint Cinderella Bowl Set', 'Kitchenware', '1950s', 235, 'Excellent — strong colour', '4 bowls, 1.5pt to 4qt', 'Pyrex opal glass', 0, 'D05',
   'Complete four-bowl set in turquoise Butterprint with the pour spouts. Colour is strong with no dishwasher fade, which is what separates a $235 set from a $70 one.', ['pyrex', 'butterprint', 'complete set']],

  ['Cowhide Barstools, Pair', 'Furniture', '1970s', 390, 'Good — hide in strong condition', '30" seat height', 'Oak, cowhide', 1, 'D09',
   'Hair-on hide over solid oak frames, made somewhere in Texas by somebody who knew what they were doing. Hide is supple with no bald patches. Both sit level.', ['cowhide', 'barstools', 'texas', 'pair']],

  ['Ironstone Pitcher and Basin', 'Pottery', 'c. 1890', 195, 'Very good — no cracks', 'Pitcher 12"H, basin 15" dia.', 'English ironstone', 0, 'C01',
   'Matched set, both pieces marked, both free of crazing on the interior which is unusual. A slight glaze pool at the basin foot from the firing.', ['ironstone', 'pitcher and basin', 'washstand']],

  ['Vintage Level, Stanley No. 3', 'Hardware', 'c. 1920', 58, 'Good — vials intact and true', '24" long', 'Rosewood, brass', 0, 'C07',
   'Rosewood body with brass bindings and both vials intact and reading true, which we checked against a modern level. Genuinely usable, though most people hang them.', ['stanley', 'tools', 'rosewood']],

  ['Chalkware Carnival Prize Dog', 'Decor', '1940s', 44, 'Fair — paint loss at ears', '11"H', 'Chalkware', 0, 'C06',
   'Carnival chalkware in the way that only carnival chalkware is. Paint loss at both ear tips. Absolutely no redeeming qualities except that it is wonderful.', ['chalkware', 'carnival', 'kitsch']],

  ['Oak Pressed-Back Rocking Chair', 'Furniture', 'c. 1905', 285, 'Good — tight joints, refinished', '42"H', 'Oak, cane seat', 1, 'C05',
   'Pressed-back detail is crisp and undamaged. Refinished at some point in a slightly warm tone. Rockers are even and the joints are tight — it does not creak, which for a 120-year-old rocker is notable.', ['rocking chair', 'pressed back', 'oak']],

  ['Silver Plate Serving Pieces, Lot of Twelve', 'Kitchenware', 'c. 1930', 84, 'Good — plate worn on two pieces', 'Various', 'Silver plate', 0, 'D13',
   'A deliberately mismatched dozen — serving spoons, a pie server, sugar tongs, two ladles. Two show plate wear at the high points. Mismatched silver on a table looks better than matched, and costs less.', ['silver plate', 'flatware', 'lot']],

  ['Framed Hill Country Landscape, Oil', 'Art', '1960s', 450, 'Very good — original frame', '24" × 36" framed', 'Oil on canvas', 0, 'D02',
   'Signed lower right, illegibly, as they always are. Cypress along a river that is almost certainly the Guadalupe. Original gilt frame with minor loss at one corner. Genuinely good brushwork in the water.', ['oil painting', 'landscape', 'texas', 'signed']],

  ['Enamel Top Kitchen Work Table', 'Furniture', '1930s', 340, 'Good — enamel chipped at one corner', '30"H × 40"W × 25"D', 'Porcelain enamel, painted wood', 1, 'D06',
   'Red-trimmed white enamel top over a repainted base, with one drawer and a pull-out cutting board. Chip at the near-left corner of the top. These get used as kitchen islands constantly and hold up to it.', ['enamel top', 'work table', 'kitchen island']],

  ['Brass and Glass Apothecary Jars, Set of Three', 'Decor', '1950s', 125, 'Excellent', '10", 12", 14"H', 'Glass, brass lids', 0, 'D05',
   'Graduated trio with weighted brass lids that seat properly. No chips at any rim. Photograph beautifully, which is why they will not last long.', ['apothecary', 'graduated set', 'brass']],

  ['Handwoven Split Oak Basket', 'Decor', 'c. 1930', 96, 'Very good — tight weave', '14" dia. × 11"H', 'Split white oak', 0, 'D04',
   'Appalachian-style split oak with a carved handle and a very tight weave. No breaks in any of the splits. These were made to be used hard and this one clearly was, and survived it.', ['basket', 'split oak', 'handmade']],

  ['Mid-Century Starburst Wall Clock', 'Decor', '1960s', 175, 'Good — new movement fitted', '24" dia.', 'Brass, walnut', 0, 'D14',
   'Twelve walnut-tipped brass rays. Original movement was dead so we fitted a new quartz movement — takes one AA and keeps perfect time.', ['starburst', 'atomic', 'midcentury', 'working']],

  ['Cut Crystal Decanter Set', 'Glassware', '1940s', 145, 'Excellent — stoppers seat true', 'Decanter 11"H, glasses 4"H', 'Cut lead crystal', 0, 'C08',
   'Decanter with six matched tumblers, deep-cut in a diamond and fan pattern. Both stoppers seat and turn cleanly. Rings properly when tapped.', ['crystal', 'decanter', 'barware']],

  ['Antique Door Hardware Lot', 'Hardware', 'c. 1900', 92, 'Good — mixed patina', '14 pieces', 'Brass, cast iron', 0, 'C07',
   'Fourteen pieces — knobs, back plates, a pair of rim locks, assorted escutcheons. Mixed finishes and mixed patina. Renovation gold if you are restoring anything of the period.', ['door hardware', 'salvage', 'restoration', 'lot']],

  ['Wicker Picnic Hamper', 'Decor', '1950s', 68, 'Good — original leather straps', '20" × 13" × 10"', 'Wicker, leather', 0, 'C06',
   'English-style hamper with the original leather closure straps, both supple and intact. Interior lining is long gone. Latches shut properly.', ['picnic basket', 'wicker', 'english']],

  ['Cast Iron Dutch Oven with Lid', 'Kitchenware', '1940s', 110, 'Very good — reseasoned', '10" dia.', 'Cast iron', 0, 'D11',
   'Unmarked but with the smooth machined cooking surface of the good era. We stripped and reseasoned it, so it is ready to cook in tonight. Lid sits flush.', ['dutch oven', 'cast iron', 'reseasoned']],

  ['Victorian Mourning Brooch', 'Jewelry', 'c. 1870', 265, 'Very good — hair work intact', '1.75" × 1.25"', 'Gold-filled, woven hair, glass', 0, 'D13',
   'Woven hair work under glass in a gold-filled frame with a working C-clasp. The hair work is intact and undisturbed. Sombre, beautiful, and completely of its period.', ['victorian', 'mourning jewelry', 'hairwork']],

  ['Galvanized Wash Tub', 'Decor', '1930s', 52, 'Good — no holes', '24" dia.', 'Galvanized steel', 0, 'D04',
   'Both handles solid, no rust-through anywhere in the base — we filled it with water to check. Ends up holding firewood or drinks at a party more often than laundry.', ['galvanized', 'wash tub', 'farmhouse']],

  ['Leather Bound Poetry Volumes, Set of Six', 'Books', 'c. 1900', 135, 'Good — some spine fade', '7" × 5" each', 'Leather, marbled boards', 0, 'C02',
   'Six matched volumes with marbled boards and gilt spine lettering, faded evenly. All bindings tight. Tennyson, Browning, and four others.', ['leather books', 'poetry', 'decorative books']],

  ['Cowboy Boot Jack, Cast Iron', 'Hardware', 'c. 1940', 38, 'Good', '12" long', 'Cast iron', 0, 'D12',
   'Beetle-form boot jack, the standard pattern, with good heavy casting. Works exactly as well as it did in 1940.', ['boot jack', 'western', 'cast iron']],

  ['Vintage Wool Serape', 'Textiles', '1950s', 185, 'Very good — vivid colour', '48" × 78"', 'Handwoven wool', 0, 'D08',
   'Saltillo-style handwoven serape in reds and indigos with a central diamond. Colour is remarkably unfaded. No moth damage anywhere, which we checked carefully.', ['serape', 'saltillo', 'handwoven', 'mexican']],

  ['Farmhouse Trestle Dining Table', 'Furniture', 'c. 1920', 1250, 'Very good — top refinished', '30"H × 84"L × 38"W', 'Pine, oak base', 1, 'C03',
   'Eight-foot pine top on an oak trestle base. The top was refinished with a matte oil that shows the grain and the old marks rather than hiding them. Seats eight comfortably, ten at a squeeze. This is the piece the room gets built around.', ['dining table', 'trestle', 'farmhouse', 'statement piece']],

  ['Green Glass Insulators, Lot of Nine', 'Glassware', 'c. 1920', 62, 'Good — two with rim flakes', '4"H each', 'Glass', 0, 'D12',
   'Nine Hemingray-style insulators in a good range of greens and aquas. Two have minor flakes at the base rim. They look best backlit on a windowsill.', ['insulators', 'hemingray', 'lot']],

  ['Sterling Napkin Rings, Set of Six', 'Jewelry', 'c. 1920', 178, 'Very good — three monogrammed', '1.75" dia.', 'Sterling silver', 0, 'C08',
   'Six sterling rings, all hallmarked. Three carry an engraved monogram, three are plain. Light polish would bring them up but the tarnish in the engraving is doing good work.', ['sterling', 'napkin rings', 'monogram']],

  ['Painted Pie Safe with Punched Tin', 'Furniture', 'c. 1890', 985, 'Good — original paint, tin intact', '58"H × 40"W × 17"D', 'Poplar, punched tin', 1, 'C05',
   'Original blue-green paint, worn through to bare wood at every place a hand would go. All six punched tin panels intact with a star-and-circle pattern. Two shelves inside. Do not strip this.', ['pie safe', 'punched tin', 'original paint', 'statement piece']],

  ['Brass Ships Clock and Barometer', 'Decor', '1960s', 295, 'Good — clock running', '6" dia. each', 'Brass, mounted on oak', 0, 'C08',
   'Matched pair on a single oak backing board. The clock runs and strikes ships bells. The barometer moves and appears accurate against the forecast, which is as far as our testing went.', ['nautical', 'ships clock', 'barometer', 'brass']],

  ['Vintage Feed Sack Fabric, Lot of Seven', 'Textiles', '1940s', 88, 'Very good — washed, no holes', 'Approx. 36" × 44" each', 'Cotton', 0, 'D10',
   'Seven full sacks opened flat and washed, in florals and shirting prints. No holes, no staining. Quilters buy these on sight.', ['feed sack', 'fabric', 'quilting', 'lot']],

  ['Wrought Iron Plant Stand, Three Tier', 'Decor', '1950s', 128, 'Good — repainted black', '36"H', 'Wrought iron', 0, 'C06',
   'Scrolled three-tier stand, repainted matte black at some point and holding up well. Stands level. Takes three medium pots.', ['plant stand', 'wrought iron', 'garden']]
];

export function seed({ force = false } = {}) {
  open();
  const existing = get('SELECT COUNT(*) AS n FROM items');
  if (existing?.n > 0 && !force) return { skipped: true, items: existing.n };

  return tx(() => {
    if (force) {
      for (const t of ['sync_conflicts', 'sync_runs', 'promo_posts', 'transfers',
        'order_items', 'orders', 'holds', 'item_events', 'items', 'dealers', 'staff', 'locations']) {
        run(`DELETE FROM ${t}`);
      }
    }

    const locIds = {};
    for (const l of LOCATIONS) {
      const info = run(`
        INSERT INTO locations (slug, name, street, city, zip, phone, hours_json, pickup_instructions, lat, lng)
        VALUES (:slug, :name, :street, :city, :zip, :phone, :hours, :pickup, :lat, :lng)`,
        {
          slug: l.slug, name: l.name, street: l.street, city: l.city, zip: l.zip,
          phone: l.phone, lat: l.lat, lng: l.lng,
          hours: JSON.stringify(l.hours), pickup: l.pickup_instructions
        });
      locIds[l.slug] = Number(info.lastInsertRowid);
    }

    const dealerIds = {};
    for (const [code, name, loc, booth, split, online] of DEALERS) {
      const info = run(`
        INSERT INTO dealers (code, name, location_id, booth, split_pct, allow_online, contact_email)
        VALUES (:code, :name, :loc, :booth, :split, :online, :email)`,
        {
          code, name, loc: locIds[loc], booth, split, online,
          email: `${code.toLowerCase()}@dealers.example`
        });
      dealerIds[code] = { id: Number(info.lastInsertRowid), booth, loc: locIds[loc] };
    }

    let n = 0;
    for (const [title, category, era, price, condition, dimensions, materials, oversized, dealerCode, description, tags] of ITEMS) {
      const dealer = dealerIds[dealerCode];
      const sku = `${dealerCode}-${String(++n).padStart(4, '0')}`;
      const shipEligible = oversized ? 0 : 1;
      const shipFlat = oversized ? null : (price > 200 ? 3500 : price > 80 ? 2200 : 1400);
      // A statement piece in each store gets featured on the home page.
      const featured = tags.includes('statement piece') ? 1 : 0;

      run(`
        INSERT INTO items
          (sku, title, description, price_cents, category, era, condition, dimensions, materials,
           dealer_id, location_id, booth, status, primary_image, images_json, tags_json,
           featured, ship_eligible, ship_flat_cents, oversized, local_delivery_eligible,
           external_source, external_id, created_at)
        VALUES
          (:sku, :title, :description, :price, :category, :era, :condition, :dimensions, :materials,
           :dealer_id, :location_id, :booth, 'available', :img, :images, :tags,
           :featured, :ship, :ship_flat, :oversized, :delivery,
           'seed', :sku, datetime('now', :age))`,
        {
          sku, title, description, price: price * 100, category, era, condition, dimensions, materials,
          dealer_id: dealer.id, location_id: dealer.loc, booth: dealer.booth,
          img: `/img/placeholder/${encodeURIComponent(sku)}.svg?c=${encodeURIComponent(category)}`,
          images: JSON.stringify([`/img/placeholder/${encodeURIComponent(sku)}.svg?c=${encodeURIComponent(category)}`]),
          tags: JSON.stringify(tags),
          featured, ship: shipEligible, ship_flat: shipFlat,
          oversized, delivery: oversized ? 1 : 0,
          age: `-${n % 45} days`
        });
    }

    // A couple of already-sold pieces so the admin does not open on an
    // unrealistically clean slate.
    run(`UPDATE items SET status = 'sold_instore' WHERE sku IN (
           SELECT sku FROM items ORDER BY id DESC LIMIT 2)`);

    for (const [name, pin, role, loc] of [
      ['Susie', '1712', 'owner', 'kerrville'],
      ['Austin', '1712', 'owner', 'kerrville'],
      ['Front Counter — Kerrville', '2468', 'staff', 'kerrville'],
      ['Front Counter — Comfort', '1357', 'staff', 'comfort']
    ]) {
      run(`INSERT INTO staff (name, pin, role, location_id) VALUES (:n, :p, :r, :l)`,
        { n: name, p: pin, r: role, l: locIds[loc] });
    }

    for (const [k, v] of Object.entries({
      shop_name: 'East End Vintage Market',
      shop_tagline: 'Curated antiques and vintage from twenty Hill Country dealers.',
      hold_minutes: '45',
      tax_rate: '0.0825',
      payment_mode: 'pay_at_pickup',
      transfer_fee_cents: '0',
      local_delivery_fee_cents: '4500',
      order_prefix: 'EEV',
      inventory_adapter: 'manual',
      sync_flag_missing: '1'
    })) setSetting(k, v);

    return { skipped: false, items: n, dealers: DEALERS.length, locations: LOCATIONS.length };
  });
}
