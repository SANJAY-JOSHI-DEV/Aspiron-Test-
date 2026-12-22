# 3D Lab: naya plan

22 Dec 2026. Abhi sirf plan aur UI ka demo bana hai. App me kuch nahi badla.
Tareeka: ek step karo, dikhao, haan mile to agla step.

## 1. Screens

| Screen | Kya hoga |
|---|---|
| **Home** | Upar ghoomta hua 3D model aur Open button. Neeche search, subject tabs, phir us class ke saare chapters NCERT ke kram me. |
| **Chapter** | Chapter ka naam, kitne models bane hain, aur models ki list. Pehle poori cheez ("Whole cells"), phir uske andar ke hisse ("Go inside a part"). Jo nahi bana, us par "Not made yet". |
| **Viewer** | Poori screen par model. Neeche teen mode: Explore, Tour, Test. |

Desktop par chapters ya parts ki list left me, model beech me, jaankari right me.

## 2. Viewer ke tools

| Button | Kaam |
|---|---|
| **Parts** | Saare hisson ki list. Har ek ko chhupao ya dikhao. |
| **Labels** | Naam kinare par, aur har naam se hisse tak ek line, jaise medical atlas me. |
| **Cut** | Slider se model ko kaat kar andar dekho. |
| **Spread** | Hisson ko ek doosre se door karo. |
| **X-ray** | Baahar ka hissa paardarshi, andar ka saaf. |
| **Reset** | Sab pehle jaisa. |
| **Kisi hisse par tap** | Naam (English + Hindi), kaam, NCERT ke points, Isolate, Hide, agla/pichhla hissa. |
| **Tour** | Step by step kahani. Camera khud sahi hisse par jaata hai. |
| **Test** | "Tap the Golgi apparatus" jaise sawaal, score, aur galat hisson ki list. |

Model ke hisaab se baad me ye bhi: chalne wale models ke liye play/pause aur speed (dil ki dhadkan, mitosis),
physics ke liye value sliders, Tour me Hindi/English awaaz.

## 3. Kis cheez se banega

| Kaam | Tool | Kharcha |
|---|---|---|
| Model banana | **Blender 5.3**, script se. Yahan chala kar aur model export karke dekh liya hai. | ₹0 |
| Phone me dikhana | **three.js**. Isme asli roshni, chhaya aur material milte hain. Purana Lab saade 2D canvas par banta hai, isliye models saade lagte the. | ₹0 |
| Model file | **.glb**, hamari apni site par rakhi hui | ₹0 |
| Human body ke bahut detail wale models | Pehle khule (open licence) medical models dekhenge. Har file ka licence padh kar hi lenge, aur jahan zaroori ho naam ka credit denge. Na mile to Blender me banayenge. | ₹0 |

**Seemayein jo dhyan me rakhni hain**

- Ek model file ka lakshya: 1 se 2 MB, sabse badi 4 MB. Phone me ek baar download, phir phone se hi khulegi.
- GitHub Pages ki seema: poori site 1 GB, aur lagbhag 100 GB download har mahine. 2 MB ke hisaab se ye mahine ke lagbhag 50,000 model download hain.
- three.js sirf Lab kholne par load hoga (lagbhag 170 KB compressed). Baaki app bhaari nahi hoga.
- Purane phone ke liye model ka ek halka version (`-lo.glb`), jisme polygons kam honge.
- App ka security rule (CSP) dheela nahi karenge. File chhoti karne ke aise tareeke lenge jinhe wasm nahi chahiye.
- Ultra ka lock app ke andar rahega. Model files public site par hongi, to koi jaankar unhe seedha khol sakta hai.

## 4. Folders

```
lab3d/
  app.js            Home, chapter, viewer ki screens
  stage.js          camera, roshni, tap, cut, spread, x-ray, labels
  lab.css           design (app ki theme ke colours aur font)
  catalog.json      class → subject → chapter → model, aur kaun sa taiyaar hai
  vendor/           three.js (fixed version)
  bio/11/08-cell/
    animal-cell/
      model.glb     3D model
      model-lo.glb  purane phone ke liye
      parts.json    har hissa: naam EN/HI, kaam, NCERT points, label ki jagah
      tour.json     Tour ke steps
      thumb.webp    chhoti photo
scripts/lab3d/      Blender ki scripts (site par nahi jaati)
```

Naya model jodne ke liye bas ek folder aur `catalog.json` me ek line. App ka code nahi badlega.

## 5. Ek model kab "taiyaar" maana jaayega

1. NCERT ke diagram ka har labelled hissa model me ho aur alag se chuna ja sake.
2. Naam aur points NCERT se milaaye hue hon, English aur Hindi dono me.
3. Saare tools us par chalein. Tour me kam se kam 4 step aur Test me 5 sawaal hon.
4. File 4 MB se kam, aur aam Android phone par ghumane me atke nahi.
5. Aapne dekh kar "haan" bola ho.

## 6. Steps

- [x] **Step 0:** Plan aur chalne wala UI demo
- [ ] **Step 1:** Aap UI pasand karein ya badlav bataayein
- [ ] **Step 2:** Dhaancha app me: folders, `catalog.json`, teeno screens, saare buttons. Purane 88 models tab tak chalte rahenge.
- [ ] **Step 3:** Pehla asli model Blender me: Animal cell
- [ ] **Step 4:** Wahi chapter poora: Cell, The Unit of Life ke 12 models, ek-ek karke
- [ ] **Step 5:** Human body: Human heart, phir Kidney aur Nephron, Brain, Eye, Ear, Skeleton
- [ ] **Step 6:** Baaki chapters, neeche ki list se

## 7. Pehla chapter detail me: Cell, The Unit of Life

| Model | Hisse jo dikhenge | Khaas cheez |
|---|---|---|
| Animal cell | Membrane, nucleus, nucleolus, rough ER, smooth ER, Golgi, mitochondria, lysosomes, ribosomes, centrosome, vacuole, cytoskeleton | Protein ka safar (Tour) |
| Plant cell | Cell wall, middle lamella, plasmodesmata, membrane, tonoplast, bada vacuole, chloroplast, nucleus, mitochondria, Golgi, ER | Animal cell se tulna |
| Bacterial cell | Glycocalyx, cell wall, membrane, mesosome, nucleoid, plasmid, 70S ribosomes, inclusion bodies, flagellum, pili, fimbriae | Flagellum ka ghoomna |
| Plasma membrane | Phospholipid bilayer, integral aur peripheral proteins, cholesterol, sugar chains | Fluid mosaic ki halchal, passive aur active transport |
| Nucleus | Do membranes, perinuclear space, pores, nucleoplasm, chromatin, nucleolus | Pore ke andar zoom |
| Mitochondrion | Outer aur inner membrane, intermembrane space, cristae, matrix, DNA, ribosomes, F₀–F₁ particles | Cut karke cristae |
| Chloroplast | Do membranes, stroma, granum, thylakoid, lumen, stroma lamellae, DNA, ribosomes | Granum ko Spread karna |
| Endoplasmic reticulum | Rough sheets, smooth tubes, lumen, ribosomes | Rough aur smooth saath-saath |
| Golgi apparatus | Cisternae, cis face, trans face, vesicles | Vesicle ka aana-jaana |
| Cilium and flagellum | 9 doublets, 2 central tubules, radial spokes, dynein arms, membrane, basal body | 9+2 ka kata hua view |
| Centriole | 9 triplets, hub, spokes | Cartwheel ka view |
| Chromosome types | Metacentric, sub-metacentric, acrocentric, telocentric, satellite | Chaaron saath me |

## 8. Saare chapters aur models (pehli list)

79 chapters, 222 models. Ye shuruaati list hai: har chapter shuru karte samay NCERT se milakar badhayenge.
Maths abhi list me nahi hai. JEE ke liye chahiye to jodenge.

### Biology, Class 11

| # | Chapter | Models |
|---|---|---|
| 1 | The Living World | Taxonomic levels ladder, Herbarium sheet |
| 2 | Biological Classification | Bacterial cell, Bacteriophage, Tobacco mosaic virus, Euglena, Paramoecium, Rhizopus |
| 3 | Plant Kingdom | Chlamydomonas, Volvox colony, Moss plant, Fern and prothallus, Cycas, Pinus cone |
| 4 | Animal Kingdom | Hydra, Sponge canal system, Tapeworm, Earthworm, Starfish, Shark |
| 5 | Morphology of Flowering Plants | Flower, cut open, Root regions, Leaf, Aestivation types, Placentation types, Bean seed |
| 6 | Anatomy of Flowering Plants | Dicot stem section, Monocot stem section, Dicot root section, Leaf section, Stomata |
| 7 | Structural Organisation in Animals | Epithelial tissue, Connective tissue, Muscle tissue, Frog: digestive system, Frog: heart |
| 8 | Cell: The Unit of Life | Animal cell, Plant cell, Bacterial cell, Plasma membrane, Nucleus, Mitochondrion, Chloroplast, Endoplasmic reticulum, Golgi apparatus, Cilium and flagellum, Centriole, Chromosome types |
| 9 | Biomolecules | Amino acid, Protein: four levels, Glucose and starch, DNA double helix, Enzyme and substrate |
| 10 | Cell Cycle and Cell Division | Mitosis, stage by stage, Meiosis, stage by stage, Crossing over |
| 11 | Photosynthesis in Higher Plants | Chloroplast, Thylakoid membrane, ATP synthase, Kranz anatomy |
| 12 | Respiration in Plants | Mitochondrion, Electron transport chain, ATP synthase |
| 13 | Plant Growth and Development | Growth regions of a root, Seed germination |
| 14 | Breathing and Exchange of Gases | Respiratory system, Lung and bronchial tree, Alveolus, Diaphragm movement |
| 15 | Body Fluids and Circulation | Human heart, Cardiac cycle, Blood vessels, Blood cells, Double circulation |
| 16 | Excretory Products and their Elimination | Urinary system, Kidney, cut open, Nephron, Malpighian body |
| 17 | Locomotion and Movement | Human skeleton, Sarcomere, Actin and myosin, Synovial joints, Skull |
| 18 | Neural Control and Coordination | Human brain, Neuron, Synapse, Reflex arc, Eye, Ear |
| 19 | Chemical Coordination and Integration | Endocrine glands map, Pituitary gland, Thyroid gland, Adrenal gland, Hormone action |

### Biology, Class 12

| # | Chapter | Models |
|---|---|---|
| 1 | Sexual Reproduction in Flowering Plants | Anther section, Pollen grain, Anatropous ovule, Embryo sac, Double fertilisation, Dicot embryo |
| 2 | Human Reproduction | Male reproductive system, Testis and seminiferous tubule, Sperm, Female reproductive system, Ovary section, Blastocyst and implantation, Placenta |
| 3 | Reproductive Health | Contraceptive methods |
| 4 | Principles of Inheritance and Variation | Dihybrid cross on chromosomes, Linkage and crossing over, Human karyotype |
| 5 | Molecular Basis of Inheritance | DNA double helix, Nucleosome, Replication fork, Transcription, Ribosome and translation, Lac operon |
| 6 | Evolution | Homologous limbs, Human skulls through time |
| 7 | Human Health and Disease | Antibody, HIV, Plasmodium life cycle, Lymphoid organs |
| 8 | Microbes in Human Welfare | Biogas plant, Sewage treatment plant |
| 9 | Biotechnology: Principles and Processes | pBR322 plasmid, Cutting with EcoRI, PCR, step by step, Stirred-tank bioreactor |
| 10 | Biotechnology and its Applications | Bt toxin action, Making of insulin |
| 11 | Organisms and Populations | Population interactions |
| 12 | Ecosystem | Food web, Ecological pyramids |
| 13 | Biodiversity and Conservation | Hotspots globe |

### Chemistry, Class 11

| # | Chapter | Models |
|---|---|---|
| 1 | Some Basic Concepts of Chemistry | The mole, in particles |
| 2 | Structure of Atom | Rutherford scattering, Bohr atom, s, p and d orbitals |
| 3 | Classification of Elements and Periodicity | Atomic radius landscape |
| 4 | Chemical Bonding and Molecular Structure | VSEPR shapes, Hybridisation, σ and π bonds, Molecular orbitals |
| 5 | Thermodynamics | Piston and cylinder |
| 6 | Equilibrium | Dynamic equilibrium in a box |
| 7 | Redox Reactions | Electron transfer |
| 8 | Organic Chemistry: Basic Principles | Isomers side by side, Inductive and resonance effects |
| 9 | Hydrocarbons | Ethane conformations, Benzene, Cyclohexane chair |

### Chemistry, Class 12

| # | Chapter | Models |
|---|---|---|
| 1 | Solutions | Osmosis cell |
| 2 | Electrochemistry | Daniell cell, Electrolytic cell |
| 3 | Chemical Kinetics | Collision theory |
| 4 | The d- and f-Block Elements | d orbitals, Lanthanoid contraction |
| 5 | Coordination Compounds | Octahedral complex, Cis and trans isomers, Optical isomers, Crystal field splitting |
| 6 | Haloalkanes and Haloarenes | SN2 inversion, SN1 carbocation |
| 7 | Alcohols, Phenols and Ethers | Hydrogen bonding in alcohols |
| 8 | Aldehydes, Ketones and Carboxylic Acids | Nucleophilic addition |
| 9 | Amines | Shape of amines |
| 10 | Biomolecules | Glucose ring forms, Protein: four levels, DNA double helix |

### Physics, Class 11

| # | Chapter | Models |
|---|---|---|
| 1 | Units and Measurements | Vernier calipers, Screw gauge |
| 2 | Motion in a Straight Line | Motion with live graphs |
| 3 | Motion in a Plane | Projectile motion, Vector addition |
| 4 | Laws of Motion | Block on an incline, Pulley systems, Banked road |
| 5 | Work, Energy and Power | Vertical loop, Collisions |
| 6 | System of Particles and Rotational Motion | Centre of mass, Torque and cross product, Rolling motion |
| 7 | Gravitation | Kepler orbits, Geostationary satellite |
| 8 | Mechanical Properties of Solids | Stretching a wire |
| 9 | Mechanical Properties of Fluids | Venturi meter, Capillary rise |
| 10 | Thermal Properties of Matter | Heat transfer |
| 11 | Thermodynamics | Carnot engine |
| 12 | Kinetic Theory | Gas in a box |
| 13 | Oscillations | Spring and block, Simple pendulum |
| 14 | Waves | Standing waves, Longitudinal wave |

### Physics, Class 12

| # | Chapter | Models |
|---|---|---|
| 1 | Electric Charges and Fields | Electric dipole, Gaussian surfaces |
| 2 | Electrostatic Potential and Capacitance | Capacitor with dielectric, Equipotential surfaces |
| 3 | Current Electricity | Drift of electrons, Wheatstone bridge |
| 4 | Moving Charges and Magnetism | Charge in a magnetic field, Solenoid, Moving coil galvanometer |
| 5 | Magnetism and Matter | Bar magnet field |
| 6 | Electromagnetic Induction | AC generator, Magnet and coil |
| 7 | Alternating Current | Transformer, LCR phasors |
| 8 | Electromagnetic Waves | Electromagnetic wave |
| 9 | Ray Optics and Optical Instruments | Lens and image, Prism, Compound microscope, Telescope |
| 10 | Wave Optics | Double slit, Single slit |
| 11 | Dual Nature of Radiation and Matter | Photoelectric effect |
| 12 | Atoms | Alpha scattering, Bohr orbits |
| 13 | Nuclei | Nuclear fission |
| 14 | Semiconductor Electronics | p–n junction, Full-wave rectifier |
