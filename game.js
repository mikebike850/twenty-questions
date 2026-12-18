// Twenty Questions, learning edition
// Think of something. The computer asks up to 20 questions, then guesses.
// It handles wrong answers, picks the smartest next question every turn,
// and learns from every game you play.
//
// Run it with:  node game.js
// Add your own list of things:  node game.js import mylist.txt
// Answer questions about the things you added:  node game.js teach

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

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

// Load what the game knows. If you have played before, memory.json
// holds everything it learned. We still look at the starter file,
// because it may have new things or questions added since then.
function loadKnowledge() {
  const starter = readJson(STARTER_FILE);
  if (!fs.existsSync(MEMORY_FILE)) return starter;
  const kb = readJson(MEMORY_FILE);
  const added = mergeStarter(kb, starter);
  if (added > 0) console.log(`(Added ${added} new things from the starter file.)`);
  return kb;
}

// Copy anything from the starter file that memory.json doesn't have yet.
// Questions are matched by their text, things by their name.
function mergeStarter(kb, starter) {
  // A quick way to look up a starter thing by its name.
  const starterByName = new Map(starter.objects.map((o) => [cleanName(o.name), o]));

  // New questions: add a column to every thing we already know.
  // Use the starter file's answer if it knows that thing, else 0 (no idea).
  starter.questions.forEach((text, sq) => {
    if (kb.questions.includes(text)) return;
    kb.questions.push(text);
    for (const obj of kb.objects) {
      const match = starterByName.get(cleanName(obj.name));
      obj.weights.push(match ? match.weights[sq] : 0);
    }
  });

  // New things: add a row, lining up each answer with the right question.
  const known = new Set(kb.objects.map((o) => cleanName(o.name)));
  let added = 0;
  for (const s of starter.objects) {
    if (known.has(cleanName(s.name))) continue;
    const weights = kb.questions.map((text) => {
      const sq = starter.questions.indexOf(text);
      return sq === -1 ? 0 : s.weights[sq];
    });
    kb.objects.push({ name: s.name, weights });
    added++;
  }
  return added;
}

// Save with one thing per line. With 900+ things, the usual
// "pretty" JSON would put every number on its own line, and the
// file would be over 100,000 lines long.
function saveKnowledge(kb) {
  const questions = kb.questions.map((q) => "    " + JSON.stringify(q)).join(",\n");
  const objects = kb.objects.map((o) => "    " + JSON.stringify(o)).join(",\n");
  const text = `{\n  "questions": [\n${questions}\n  ],\n  "objects": [\n${objects}\n  ]\n}\n`;
  fs.writeFileSync(MEMORY_FILE, text);
}

// ---------- Asking the player ----------

// Ask one question and turn the letter typed into a number.
// If allowQuit is true, typing q returns the word "quit".
async function askAnswer(rl, prompt, allowQuit = false) {
  const help = allowQuit ? `${ANSWER_HELP} (q)uit` : ANSWER_HELP;
  while (true) {
    const key = (await rl.question(`${prompt}\n  ${help} > `)).trim().toLowerCase()[0];
    if (allowQuit && key === "q") return "quit";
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

// Make names easy to compare: lower case, no leading "a", "an" or "the".
// So "A Dog", "the dog" and "dog" all count as the same thing.
function cleanName(name) {
  return name.toLowerCase().trim().replace(/^(a|an|the)\s+/, "");
}

// Find an object by name.
function findByName(kb, name) {
  return kb.objects.find((o) => cleanName(o.name) === cleanName(name));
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
  console.log("Think of an animal, plant, food, rock, metal, or everyday object.");
  console.log("Wrong answers are OK, I can handle a few.");

  do {
    await playRound(rl, kb);
    saveKnowledge(kb);
  } while (await askYesNo(rl, "\nPlay again?"));

  console.log("Thanks for playing!");
  rl.close();
}

// ---------- Importing your own list ----------
//
// node game.js import mylist.txt
//
// The file can be:
//   1. A plain list. One thing per line, or several on a line split
//      by commas.
//   2. A CSV file (like a spreadsheet saved as CSV). The first line
//      must have a column called "word" or "name". Any other column
//      whose title matches a question (like "Is it alive?") gets used
//      as answers. A few short column titles work too, see below.
//
// New things start with 0 ("no idea") for every question the file
// doesn't answer. The game fills those in as you play, or you can run
// "node game.js teach" to answer a few questions about each one.

// Short CSV column titles and the question each one means.
const CSV_COLUMNS = {
  is_living: "Is it alive?",
  can_move_on_own: "Can it move on its own?",
  can_fly: "Can it fly?",
  is_edible: "Can you eat it?",
  larger_than_human: "Is it bigger than a person?",
  is_human_made: "Is it made by people?",
};

// Split one CSV line into cells. Handles "quoted, cells" with commas inside.
function splitCsvLine(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (const ch of line) {
    if (ch === '"') quoted = !quoted;
    else if (ch === "," && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else cell += ch;
  }
  cells.push(cell.trim());
  return cells;
}

// Turn a cell like "yes" or "probably" into a number from -1 to 1.
// Returns null when the cell is empty or makes no sense.
function parseAnswer(text) {
  const t = text.toLowerCase();
  if (["y", "yes", "true"].includes(t)) return 1;
  if (["n", "no", "false"].includes(t)) return -1;
  if (["p", "probably"].includes(t)) return 0.5;
  if (["d", "doubtful"].includes(t)) return -0.5;
  if (["s", "sometimes"].includes(t)) return 0;
  const num = Number(t);
  if (t !== "" && !isNaN(num)) return Math.max(-1, Math.min(1, num));
  return null;
}

function importFile(file) {
  if (!file) {
    console.log("Tell me which file to import, like this:  node game.js import mylist.txt");
    return;
  }
  if (!fs.existsSync(file)) {
    console.log(`I can't find the file "${file}".`);
    return;
  }

  const kb = loadKnowledge();
  const lines = fs.readFileSync(file, "utf8")
    .split(/\r?\n/)              // split into lines (works for Windows files too)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (lines.length === 0) {
    console.log("That file is empty.");
    return;
  }

  // Is the first line a CSV header with a "word" or "name" column?
  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  let nameCol = header.indexOf("word");
  if (nameCol === -1) nameCol = header.indexOf("name");
  const isCsv = nameCol !== -1;

  // For a CSV, work out which question each column answers.
  // columnQuestion[c] is a question number, or -1 if we can't use that column.
  let columnQuestion = [];
  if (isCsv) {
    lines.shift(); // the header isn't a thing to import
    const lowerQuestions = kb.questions.map((q) => q.toLowerCase());
    columnQuestion = header.map((h) => {
      const text = CSV_COLUMNS[h] ? CSV_COLUMNS[h].toLowerCase() : h;
      return lowerQuestions.indexOf(text);
    });
    const used = header.filter((h, c) => columnQuestion[c] !== -1);
    console.log(`CSV file. Using these columns as answers: ${used.join(", ") || "none"}`);
  }

  let added = 0;
  let alreadyKnown = 0;
  for (const line of lines) {
    // A plain list line can hold several names split by commas.
    const rows = isCsv ? [splitCsvLine(line)] : line.split(",").map((n) => [n.trim()]);
    for (const cells of rows) {
      const name = cells[isCsv ? nameCol : 0];
      if (!name) continue;

      let obj = findByName(kb, name);
      if (!obj) {
        // A brand new thing: "no idea" (0) for every question for now.
        // "imported" marks it so "node game.js teach" knows to ask about it.
        obj = { name, weights: kb.questions.map(() => 0), imported: true };
        kb.objects.push(obj);
        added++;
      } else {
        alreadyKnown++;
      }

      // Copy in any answers from the CSV. We only fill in blanks (0),
      // so we never overwrite something the game already learned.
      cells.forEach((cell, c) => {
        const q = columnQuestion[c];
        if (q === undefined || q === -1) return;
        const value = parseAnswer(cell);
        if (value !== null && obj.weights[q] === 0) obj.weights[q] = value;
      });
    }
  }

  saveKnowledge(kb);
  console.log(`Added ${added} new things. Already knew ${alreadyKnown}.`);
  if (isCsv && alreadyKnown > 0) console.log("For those, I only filled in answers I didn't have yet.");
  console.log(`I now know ${kb.objects.length} things.`);
  if (added > 0) {
    console.log("New things start with blank answers. I'll fill them in as you play.");
    console.log("To speed that up, run:  node game.js teach");
  }
}

// ---------- Teaching mode ----------
//
// node game.js teach
//
// Goes through the things you imported and asks you the most useful
// questions about each one, so the game can tell them apart sooner.

const TEACH_QUESTIONS = 10; // questions to ask about each thing

async function teach() {
  const kb = loadKnowledge();
  const todo = kb.objects.filter((o) => o.imported);
  if (todo.length === 0) {
    console.log("Nothing to teach right now. Import a list first:  node game.js import mylist.txt");
    return;
  }

  // Rank the questions by how well they split ALL the things the game
  // knows (the same "spread" idea as pickQuestion, with every thing
  // counted equally). Questions near the top are the most useful.
  const spread = kb.questions.map((_, q) => {
    const values = kb.objects.map((o) => o.weights[q] ?? 0);
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    return values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  });
  const ranked = kb.questions.map((_, q) => q).sort((a, b) => spread[b] - spread[a]);

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log(`${todo.length} things need answers. I'll ask up to ${TEACH_QUESTIONS} questions about each.`);
  console.log("Type q any time to stop. Your answers are saved as you go.");

  for (const obj of todo) {
    console.log(`\n--- ${obj.name} ---`);
    // Only ask questions we have no answer for yet (0 means no idea).
    const questions = ranked.filter((q) => obj.weights[q] === 0).slice(0, TEACH_QUESTIONS);
    for (const q of questions) {
      const value = await askAnswer(rl, `${obj.name}: ${kb.questions[q]}`, true);
      if (value === "quit") {
        saveKnowledge(kb);
        console.log("Saved. Run teach again any time to keep going.");
        rl.close();
        return;
      }
      if (value !== null) obj.weights[q] = value;
    }
    delete obj.imported; // done with this one
    saveKnowledge(kb);
  }

  console.log("\nAll done. Every imported thing has answers now.");
  rl.close();
}

// ---------- Start here ----------
//
// process.argv holds the words typed after "node game.js".
// No extra words means play the game.

const [command, arg] = process.argv.slice(2);
if (command === "import") importFile(arg);
else if (command === "teach") teach();
else main();
