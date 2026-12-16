// Twenty Questions, learning edition
// Think of something. The computer asks up to 20 questions, then guesses.
// It handles wrong answers, picks the smartest next question every turn,
// and learns from every game you play.
//
// Run it with:  node game.js

const fs = require("fs");
const path = require("path");
const readline = require("readline/promises");

const STARTER_FILE = path.join(__dirname, "starter-knowledge.json");
const MEMORY_FILE = path.join(__dirname, "memory.json");

const MAX_QUESTIONS = 20;   // guess no later than this
const BONUS_QUESTIONS = 5;  // after a wrong guess at 20, ask up to 5 more
const MAX_GUESSES = 3;
const LEARN_RATE = 0.3;     // how far one game moves a weight (0 to 1)

// ---------------------------------------------------------------
// THE BIG IDEA: a table of weights instead of a tree
//
// The game knows a list of questions and a list of objects.
// Every object has one number (a "weight") per question, from -1 to 1:
//    1   means "yes"        -1  means "no"
//    0.5 means "probably"    0  means "sometimes" or "no idea yet"
//
// Each answer you give is also a number. The game scores every object
// by how close its weights are to your answers. One wrong answer only
// costs the right object a little, so the game can still win.
//
// When a game ends, the game nudges the weights toward your answers.
// That is how it learns.
// ---------------------------------------------------------------

// Every answer the player can type, and the number it stands for.
// null means "skip this question, it tells me nothing".
const ANSWERS = {
  y: { label: "Yes", value: 1 },
  p: { label: "Probably", value: 0.5 },
  s: { label: "Sometimes", value: 0 },
  d: { label: "Doubtful", value: -0.5 },
  n: { label: "No", value: -1 },
  u: { label: "Unknown", value: null },
};
const ANSWER_HELP = "(y)es (n)o (p)robably (d)oubtful (s)ometimes (u)nknown";

// ---------- Loading and saving ----------

function loadKnowledge() {
  const file = fs.existsSync(MEMORY_FILE) ? MEMORY_FILE : STARTER_FILE;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function saveKnowledge(kb) {
  fs.writeFileSync(MEMORY_FILE, JSON.stringify(kb, null, 2));
}

// ---------- Asking the player ----------

async function askAnswer(rl, prompt) {
  while (true) {
    const key = (await rl.question(`${prompt}\n  ${ANSWER_HELP} > `)).trim().toLowerCase()[0];
    if (ANSWERS[key]) return ANSWERS[key].value;
    console.log("  Type one letter: y, n, p, d, s or u.");
  }
}

async function askYesNo(rl, prompt) {
  while (true) {
    const a = (await rl.question(`${prompt} (y/n) > `)).trim().toLowerCase();
    if (a === "y" || a === "yes") return true;
    if (a === "n" || a === "no") return false;
  }
}

async function askText(rl, prompt) {
  while (true) {
    const a = (await rl.question(`${prompt} `)).trim();
    if (a !== "") return a;
  }
}

// ---------- The brain ----------

// How well does one object match the answers so far?
// For each answered question we add 1 minus the distance between
// the answer and the object's weight. A perfect match adds 1.
// A total mismatch (yes vs no, distance 2) adds -1.
function scoreObject(obj, answers) {
  let score = 0;
  for (const [q, value] of answers) {
    const weight = obj.weights[q] ?? 0;
    score += 1 - Math.abs(value - weight);
  }
  return score;
}

// Turn scores into chances that add up to 1 (this is called "softmax").
// A higher score gets a much bigger chance. Ruled out objects get 0.
function chances(kb, answers, ruledOut) {
  const scores = kb.objects.map((o, i) => (ruledOut.has(i) ? -Infinity : scoreObject(o, answers)));
  const best = Math.max(...scores);
  const raw = scores.map((s) => Math.exp((s - best) * 1.5));
  const total = raw.reduce((a, b) => a + b, 0);
  return raw.map((r) => r / total);
}

// Pick the question that best splits the likely objects in two.
// We look at each unasked question and measure how much the likely
// objects disagree on it (the "variance"). A question where half the
// likely objects say yes and half say no is the most useful one.
function pickQuestion(kb, probs, asked) {
  let bestQ = -1;
  let bestSpread = -1;
  kb.questions.forEach((_, q) => {
    if (asked.has(q)) return;
    let mean = 0;
    kb.objects.forEach((o, i) => (mean += probs[i] * (o.weights[q] ?? 0)));
    let spread = 0;
    kb.objects.forEach((o, i) => (spread += probs[i] * ((o.weights[q] ?? 0) - mean) ** 2));
    if (spread > bestSpread) {
      bestSpread = spread;
      bestQ = q;
    }
  });
  return bestQ; // -1 means we ran out of questions
}

function topObject(probs) {
  let best = 0;
  probs.forEach((p, i) => { if (p > probs[best]) best = i; });
  return best;
}

// ---------- Learning ----------

// Move an object's weights a little toward the player's answers.
function learnFrom(obj, answers) {
  for (const [q, value] of answers) {
    const old = obj.weights[q] ?? 0;
    obj.weights[q] = Math.round((old + LEARN_RATE * (value - old)) * 100) / 100;
  }
}

// Find an object by name. Ignores case and a leading "a", "an" or "the".
function findByName(kb, name) {
  const clean = (s) => s.toLowerCase().replace(/^(a|an|the)\s+/, "").trim();
  return kb.objects.find((o) => clean(o.name) === clean(name));
}

// The player beat us. Find out what it was and learn it.
async function learnAfterLoss(rl, kb, answers) {
  const name = await askText(rl, "\nYou win! What were you thinking of?");
  let obj = findByName(kb, name);
  if (obj) {
    console.log(`I know ${obj.name}. Your answers will help me next time.`);
  } else {
    // New object. Unknown on every question (0) until we learn more.
    obj = { name, weights: kb.questions.map(() => 0) };
    kb.objects.push(obj);
    console.log(`I didn't know "${name}" yet. I'll remember it.`);
    // Start the new object right on the player's answers.
    for (const [q, value] of answers) obj.weights[q] = value;
  }
  learnFrom(obj, answers);

  // Optional: let the player add a brand new question.
  if (await askYesNo(rl, "Want to teach me a new question?")) {
    const text = await askText(rl, "Type a question:");
    const value = await askAnswer(rl, `For ${obj.name}, what is the answer?`);
    kb.questions.push(text);
    // Every object gets a 0 (unknown) for the new question, except this one.
    for (const o of kb.objects) o.weights.push(0);
    obj.weights[kb.questions.length - 1] = value ?? 0;
  }
}

// ---------- One round ----------

async function playRound(rl, kb) {
  const answers = new Map(); // question index -> answer value (skips unknowns)
  const asked = new Set();   // every question index we have asked
  const ruledOut = new Set(); // objects we guessed wrong
  let guesses = 0;
  let limit = MAX_QUESTIONS;
  let justGuessed = false;    // ask at least one question between guesses

  for (let count = 1; count <= limit + 1; count++) {
    const probs = chances(kb, answers, ruledOut);
    const top = topObject(probs);

    // Guess when we hit the limit, or earlier if we feel very sure.
    const sure = count > 10 && probs[top] > 0.85 && !justGuessed;
    const outOfQuestions = pickQuestion(kb, probs, asked) === -1;
    if (count > limit || sure || outOfQuestions) {
      guesses++;
      const obj = kb.objects[top];
      if (await askYesNo(rl, `\nI think it is ${obj.name}. Am I right?`)) {
        console.log(`I win! I got it in ${count - 1} questions.`);
        learnFrom(obj, answers);
        return;
      }
      ruledOut.add(top);
      if (guesses >= MAX_GUESSES || ruledOut.size === kb.objects.length) break;
      if (count > limit) {
        if (limit >= MAX_QUESTIONS + BONUS_QUESTIONS) break;
        limit += BONUS_QUESTIONS;
        console.log(`Hmm. Give me ${BONUS_QUESTIONS} more questions.`);
      }
      justGuessed = true;
      count--; // a guess doesn't use up a question
      continue;
    }

    const q = pickQuestion(kb, probs, asked);
    asked.add(q);
    const value = await askAnswer(rl, `\nQ${count}. ${kb.questions[q]}`);
    if (value !== null) answers.set(q, value);
    justGuessed = false;
  }

  await learnAfterLoss(rl, kb, answers);
}

// ---------- Main loop ----------

async function main() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const kb = loadKnowledge();

  console.log("Twenty Questions");
  console.log(`I know ${kb.objects.length} things and ${kb.questions.length} questions.`);
  console.log("Think of an animal, food, or object. Wrong answers are OK, I can handle a few.");

  do {
    await playRound(rl, kb);
    saveKnowledge(kb);
  } while (await askYesNo(rl, "\nPlay again?"));

  console.log("Thanks for playing!");
  rl.close();
}

main();
