import type { StudyLesson } from "../types";

export interface SubjectMeta {
  id: string;
  name: string;
  category: string;
}

export const STUDY_SUBJECTS: SubjectMeta[] = [
  { id: "physics", name: "Physics", category: "Sciences" },
  { id: "mathematics", name: "Mathematics", category: "Mathematics" },
  { id: "chemistry", name: "Chemistry", category: "Sciences" },
  { id: "biology", name: "Biology", category: "Sciences" },
  { id: "computer-science", name: "Computer Science", category: "Computing" },
  { id: "economics", name: "Economics", category: "Commerce" },
  { id: "psychology", name: "Psychology", category: "Social Sciences" },
  { id: "history", name: "History", category: "Humanities" },
  { id: "business", name: "Business", category: "Commerce" },
  { id: "accounting", name: "Accounting", category: "Commerce" },
  { id: "further-maths", name: "Further Maths", category: "Mathematics" },
  { id: "ict", name: "ICT", category: "Computing" },
  { id: "law", name: "Law", category: "Humanities" },
  { id: "literature", name: "Literature", category: "Humanities" },
  { id: "sociology", name: "Sociology", category: "Social Sciences" },
  { id: "media-studies", name: "Media Studies", category: "Social Sciences" },
  { id: "global-perspectives", name: "Global Perspectives", category: "Research" },
  { id: "travel-tourism", name: "Travel & Tourism", category: "Applied" },
];

export const SUBJECT_STARTERS: Record<string, StudyLesson> = {
  physics: {
    subjectId: "physics",
    title: "Simple Harmonic Motion (SHM)",
    rawNotes:
      "Simple Harmonic Motion (SHM) Core Notes:\n- SHM happens when acceleration is proportional to displacement from a fixed equilibrium point and always pulls back toward it: a = -ω²x.\n- Angular frequency ω = 2πf = 2π / T.\n- Velocity at displacement x: v = ±ω√(x₀² - x²); max speed v₀ = ωx₀ happens right at equilibrium (x = 0).\n- Total mechanical energy stays constant in undamped SHM: E = ½mω²x₀² (kinetic and potential energy continuously trade places).\n- Light damping shrinks amplitude over time while keeping the period T steady.",
    boardSteps: [
      {
        type: "heading",
        tag: "Physics · Core Idea",
        text: "Simple Harmonic Motion (SHM)",
        voice:
          "Hey! Let's break down Simple Harmonic Motion. Once you picture how a swing or spring keeps pulling back to the middle, the math makes total sense.",
      },
      {
        type: "bullet",
        items: [
          "The further you pull it from the middle (x), the harder it snaps back.",
          "The minus sign just means acceleration ALWAYS points back toward the center.",
        ],
        voice:
          "Basically, the further you pull an object from its resting spot, the stronger the pull back, and that minus sign just means it always aims toward the center.",
      },
      {
        type: "diagram",
        title: "Displacement vs Time Wave",
        kind: "graph",
        caption: "Crosses equilibrium (x = 0) at top speed; pauses briefly at ±x₀",
        curvePoints: {
          xLabel: "Time (t)",
          yLabel: "x",
          points: [
            [0, 0],
            [12, 70],
            [25, 100],
            [38, 70],
            [50, 0],
            [62, -70],
            [75, -100],
            [88, -70],
            [100, 0],
          ],
          highlightLabel: "Max x₀ (v = 0)",
        },
        voice:
          "Check out the wave sketch: it zips fastest right through the middle at x equals zero, and momentarily stops at the peaks before turning around.",
      },
      {
        type: "formula",
        label: "The Golden SHM Equation",
        equation: "a = −ω²x   |   ω = 2πf = 2π / T",
        keyNote: "In plain English: bigger stretch x = stronger snap-back acceleration a",
        voice:
          "Here's the key rule: a equals minus omega squared x, where omega is two pi f.",
      },
      {
        type: "worked-example",
        title: "Quick Number Check",
        given: "Frequency f = 5.0 Hz, Amplitude x₀ = 0.040 m",
        steps: [
          "Find ω = 2π × 5.0 = 10π ≈ 31.4 rad/s",
          "Max acceleration a₀ = ω²x₀ = (31.4)² × 0.040",
        ],
        answer: "a₀ ≈ 39.5 m/s²",
        voice:
          "Quick example: with 5 hertz and 0.04 meters, omega is 10 pi, so max acceleration works out to about 39.5 meters per second squared.",
      },
      {
        type: "question",
        prompt:
          "At the exact moment a pendulum swings through the center equilibrium (x = 0), what is true about its speed and acceleration?",
        options: [
          "Speed is zero, acceleration is max",
          "Speed is max, acceleration is zero",
          "Both speed and acceleration are max",
          "Both speed and acceleration are zero",
        ],
        correctIndex: 1,
        hint: "Recall a = −ω²x — plug in x = 0 first!",
        explanation:
          "At x = 0 there is zero net restoring force so acceleration is 0, while all potential energy has converted into maximum speed (v₀ = ωx₀).",
        sourceRef: "Simple Harmonic Motion Core Notes",
        voice:
          "Before we move on, try this quick check question right on the board—think about what happens right at the center!",
      },
      {
        type: "callout",
        title: "Intuition Check",
        text: "Kinetic energy peaks right at the middle (x = 0), potential energy peaks at the edges (±x₀), and total energy stays locked!",
        voice:
          "Bottom line: kinetic energy peaks in the middle, potential energy peaks at the ends, and total energy stays constant. Make sense so far?",
      },
    ],
    notesSections: [
      {
        index: "01",
        label: "Core Definition",
        title: "What Makes Motion Simple Harmonic?",
        bullets: [
          "Acceleration is directly proportional to displacement from a fixed equilibrium position (a ∝ −x).",
          "Acceleration always points back toward equilibrium (that's the negative sign).",
        ],
        formula: "a = −(2πf)² x",
      },
      {
        index: "02",
        label: "Speed & Energy",
        title: "How Speed & Energy Trade Places",
        bullets: [
          "Speed at any displacement x is v = ±ω√(x₀² − x²).",
          "Kinetic energy hits its max at x = 0 while potential energy peaks at x = ±x₀; total energy E = ½mω²x₀² doesn't change.",
        ],
        formula: "v₀ = ωx₀   |   E_total = ½mω²x₀²",
      },
      {
        index: "03",
        label: "Damping",
        title: "What Happens in the Real World",
        bullets: [
          "Light damping drains energy gradually so amplitude shrinks over time, while the period T stays nearly identical.",
          "Critical damping (like car shocks) settles the system smoothly without bouncing.",
        ],
      },
    ],
    flashcards: [
      {
        front: "What are the two rules for Simple Harmonic Motion?",
        back: "1. Acceleration is proportional to displacement from equilibrium. 2. Acceleration always points back toward equilibrium.",
        status: "Mastered",
      },
      {
        front: "Where does an oscillator hit maximum speed, and what is the formula?",
        back: "Right at equilibrium (x = 0), with v₀ = ωx₀.",
        status: "Familiar",
      },
      {
        front: "Why is there a minus sign in a = −ω²x?",
        back: "Because acceleration and displacement always point in opposite directions.",
        status: "Learning",
      },
      {
        front: "What does light damping change vs keep the same?",
        back: "It shrinks amplitude over time, while the period T stays almost unchanged.",
        status: "Unfamiliar",
      },
    ],
    quiz: [
      {
        question:
          "A particle in SHM oscillates at 5.0 Hz with an amplitude of 0.040 m. What is its maximum acceleration?",
        options: ["1.26 m/s²", "39.5 m/s²", "19.7 m/s²", "0.20 m/s²"],
        correctIndex: 1,
        explanation:
          "First grab ω = 2πf = 10π rad/s. Then max acceleration is ω²x₀ = (10π)² × 0.040 ≈ 39.5 m/s².",
      },
      {
        question: "Where does a swinging pendulum have its highest kinetic energy?",
        options: [
          "At its highest turning point",
          "Halfway down",
          "Right at the bottom equilibrium point (x = 0)",
          "Everywhere equally",
        ],
        correctIndex: 2,
        explanation:
          "All potential energy converts into speed right as it passes through the middle (x = 0).",
      },
    ],
    cloze: [
      {
        sentence:
          "In SHM, acceleration is proportional to _______ from the equilibrium position.",
        answer: "displacement",
        hint: "Symbol x in a = -ω²x",
      },
      {
        sentence:
          "At maximum amplitude x = ±x₀, the instantaneous speed is _______.",
        answer: "zero",
        hint: "It stops for an instant to turn around",
      },
    ],
  },

  biology: {
    subjectId: "biology",
    title: "Light-Dependent Photosynthesis",
    rawNotes:
      "Light-Dependent Photosynthesis Notes:\n- Takes place on thylakoid membranes inside chloroplasts.\n- Light excites electrons in Photosystem II (P680) and Photosystem I (P700).\n- Photolysis splits water at PSII: H2O -> 2H+ + 2e- + 1/2 O2.\n- Electron transport chain pumps H+ into the thylakoid lumen, creating a proton gradient.\n- Chemiosmosis: H+ ions flow through ATP synthase to make ATP, while NADP+ accepts electrons + H+ to form NADPH.",
    boardSteps: [
      {
        type: "heading",
        tag: "Biology · Photosynthesis",
        text: "Light-Dependent Stage",
        voice:
          "Let's map out the light-dependent reactions of photosynthesis. Picture sunlight charging up electrons like a solar battery.",
      },
      {
        type: "diagram",
        title: "Electron & Proton Chain",
        kind: "flow",
        caption: "Happens right across the thylakoid membrane",
        nodes: [
          { label: "Water Splits", detail: "H₂O → 2H⁺ + 2e⁻ + ½O₂" },
          { label: "PSII & ETC", detail: "Pumps H⁺ into lumen" },
          { label: "ATP Synthase", detail: "Chemiosmosis makes ATP" },
          { label: "PSI → NADPH", detail: "Reduces NADP⁺" },
        ],
        voice:
          "Water splits at Photosystem 2, electrons ride the transport chain to pump protons into the lumen, protons rush back through ATP synthase to make ATP, and Photosystem 1 makes NADPH.",
      },
      {
        type: "table",
        headers: ["Pathway", "Photosystems", "What You Get"],
        rows: [
          ["Non-Cyclic", "PSII + PSI", "ATP, NADPH, and Oxygen"],
          ["Cyclic", "PSI only", "Extra ATP only (no O₂ or NADPH)"],
        ],
        voice:
          "Non-cyclic uses both photosystems to produce ATP, NADPH, and oxygen; cyclic loops electrons around Photosystem 1 just for extra ATP.",
      },
      {
        type: "callout",
        title: "Intuition Check",
        text: "Think of the thylakoid lumen like a water dam full of H⁺ ions—ATP synthase is the turbine spinning out ATP as they rush back out!",
        voice:
          "Think of the thylakoid lumen like a dam holding back protons—ATP synthase is the turbine making ATP as they flow out.",
      },
    ],
    notesSections: [
      {
        index: "01",
        label: "Light Capture",
        title: "Photoactivation & Water Splitting",
        bullets: [
          "Chlorophyll in PSII loses excited electrons when hit by light.",
          "Photolysis splits water to replace those electrons and releases O₂.",
        ],
        formula: "H₂O → 2H⁺ + 2e⁻ + ½O₂",
      },
      {
        index: "02",
        label: "Energy Output",
        title: "Chemiosmosis & NADPH",
        bullets: [
          "Protons accumulate in the thylakoid lumen and diffuse through ATP synthase to phosphorylate ADP into ATP.",
          "Electrons reaching PSI reduce NADP⁺ into NADPH for the Calvin cycle.",
        ],
      },
    ],
    flashcards: [
      {
        front: "Where do light-dependent reactions happen?",
        back: "Across the thylakoid membranes (grana) of chloroplasts.",
        status: "Mastered",
      },
      {
        front: "What does cyclic photophosphorylation produce?",
        back: "ATP only—no NADPH and no oxygen.",
        status: "Familiar",
      },
      {
        front: "Why is water needed in photosynthesis?",
        back: "Photolysis splits water to supply electrons to PSII, protons for chemiosmosis, and O₂ gas.",
        status: "Learning",
      },
    ],
    quiz: [
      {
        question: "Where do H⁺ ions build up to power ATP synthase?",
        options: ["Stroma", "Thylakoid lumen", "Cytoplasm", "Outer envelope"],
        correctIndex: 1,
        explanation:
          "The electron transport chain pumps protons from the stroma into the thylakoid lumen.",
      },
    ],
    cloze: [
      {
        sentence: "Splitting water with light energy at PSII is called _______.",
        answer: "photolysis",
        hint: "Photo + lysis",
      },
    ],
  },

  "computer-science": {
    subjectId: "computer-science",
    title: "Big-O & Binary Search",
    rawNotes:
      "Big-O & Binary Search Notes:\n- Binary search requires a sorted list.\n- Compares the middle item mid = Math.floor((low + high) / 2) and discards half the search space each step.\n- Worst-case time complexity: O(log₂ n); Best-case: O(1); Iterative space: O(1).\n- Linear search runs in O(n) and works on unsorted lists.",
    boardSteps: [
      {
        type: "heading",
        tag: "Computer Science · Algorithms",
        text: "Big-O & Binary Search",
        voice:
          "Let's look at Binary Search. Imagine guessing a number from 1 to 1,000 by always cutting the range right down the middle.",
      },
      {
        type: "diagram",
        title: "Halving Search Space",
        kind: "flow",
        caption: "From 1,024 items down to 1 in just 10 checks",
        nodes: [
          { label: "1,024 items", detail: "Check middle" },
          { label: "512 left", detail: "Drop wrong half" },
          { label: "256 left", detail: "Repeat mid check" },
          { label: "Found!", detail: "Max 10 steps" },
        ],
        voice:
          "Every single check slices the remaining items in half—1,024 drops to 512, then 256, taking at most 10 checks total.",
      },
      {
        type: "formula",
        label: "Midpoint & Complexity",
        equation: "mid = Math.floor((low + high) / 2)   |   Time: O(log₂ n)",
        keyNote: "Only works if the list is sorted first!",
        voice:
          "Find mid with integer division of low plus high by 2, which gives logarithmic O of log n time.",
      },
      {
        type: "callout",
        title: "Common Bug to Dodge",
        text: "Always move low = mid + 1 and high = mid - 1 (never just mid) so your loop doesn't freeze on two items!",
        voice:
          "Watch out for the classic off-by-one bug: always set low to mid plus 1 and high to mid minus 1.",
      },
    ],
    notesSections: [
      {
        index: "01",
        label: "Big-O Intuition",
        title: "How Work Scales with Input Size",
        bullets: [
          "Order from fastest to slowest: O(1) < O(log n) < O(n) < O(n log n) < O(n²).",
          "Binary search runs in O(log n) worst-case time and O(1) space iteratively.",
        ],
      },
    ],
    flashcards: [
      {
        front: "What must be true before running Binary Search?",
        back: "The list has to be sorted.",
        status: "Mastered",
      },
      {
        front: "Worst-case time complexity of Binary Search?",
        back: "O(log₂ n)",
        status: "Familiar",
      },
    ],
    quiz: [
      {
        question: "Roughly how many checks does binary search need at most on 1,024 sorted items?",
        options: ["10", "512", "100", "1,024"],
        correctIndex: 0,
        explanation: "Because 2¹⁰ = 1,024, halving 10 times narrows down to 1 item.",
      },
    ],
    cloze: [
      {
        sentence: "Binary search only works correctly when the array is already _______.",
        answer: "sorted",
        hint: "Ordered from smallest to largest",
      },
    ],
  },
};

export function getStarterLesson(subjectId: string, customName?: string): StudyLesson {
  if (SUBJECT_STARTERS[subjectId]) {
    return JSON.parse(JSON.stringify(SUBJECT_STARTERS[subjectId])) as StudyLesson;
  }
  const found = STUDY_SUBJECTS.find((s) => s.id === subjectId);
  const meta = found ?? {
    id: subjectId,
    name: customName || subjectId.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    category: "Custom",
  };
  return {
    subjectId: meta.id,
    title: `${meta.name} Workspace`,
    rawNotes: `${meta.name} starter notes:\n- Upload your class notes, notebook photos, lecture videos, multiple YouTube videos, or study websites to build your custom ${meta.name} knowledge base.\n- Ask Lumen anything casually in chat or by voice to break down concepts visually on the whiteboard!`,
    boardSteps: [
      {
        type: "heading",
        tag: `${meta.name} · Ready`,
        text: `Welcome to ${meta.name}`,
        voice: `Hey! Ready to tackle ${meta.name} together. Drop in your notes, lecture videos, YouTube links, or websites—or just ask me any topic directly!`,
      },
      {
        type: "diagram",
        title: "How We Can Study Together",
        kind: "flow",
        caption: "Any source you add strengthens Lumen's explanations",
        nodes: [
          { label: "Add Sources", detail: "Notes, videos, YouTube, web" },
          { label: "Talk or Type", detail: "Ask naturally" },
          { label: "Live Board", detail: "Visual sketches & examples" },
        ],
        voice:
          "Add notes, videos, YouTube links, or websites anytime, and ask me whatever you want—I'll sketch it right here on the board.",
      },
      {
        type: "callout",
        title: "Try Asking Me",
        text: `Hit "Add Sources" up top to upload notes or add up to 12 YouTube videos, or ask right now: "Explain the core basics of ${meta.name} on the board!"`,
        voice: `Try adding your notes or videos up top, or just ask me to explain any ${meta.name} topic right now.`,
      },
    ],
    notesSections: [
      {
        index: "01",
        label: "Getting Started",
        title: `Build Your ${meta.name} Knowledge Base`,
        bullets: [
          "Upload handwritten note photos, PDFs, or lecture videos.",
          "Paste up to 12 YouTube videos or study websites to synthesize clean notes automatically.",
        ],
      },
    ],
    flashcards: [
      {
        front: `How does Lumen use your ${meta.name} sources?`,
        back: "It synthesizes your uploaded notes, videos, multiple YouTube videos, and websites into one live knowledge base and explains them visually on the board.",
        status: "Learning",
      },
    ],
    quiz: [
      {
        question: `Which sources can you feed into your ${meta.name} study workspace?`,
        options: [
          "Only plain text",
          "Notes, photos, PDFs, videos, multiple YouTube videos, and websites",
          "Only flashcards",
          "None",
        ],
        correctIndex: 1,
        explanation:
          "Lumen reads multimodal files, lecture videos, multiple YouTube videos, and study websites to enrich your notes.",
      },
    ],
    cloze: [
      {
        sentence: "Lumen draws visual diagrams and worked examples right on the Live _______.",
        answer: "Board",
        hint: "Main interactive canvas",
      },
    ],
  };
}
