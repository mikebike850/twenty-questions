// Twenty Questions
// Think of something. The computer asks yes/no questions, then guesses.
// When it guesses wrong, you teach it a new question, and it remembers.
//
// Run it with:  node game.js

// "require" loads code that ships with Node.js.
// fs lets us read and write files. path builds file paths safely.
// readline/promises lets us ask the player questions and wait for answers.
const fs = require("fs");
const path = require("path");
const readline = require("readline/promises");

// __dirname is the folder this file lives in.
// The starter tree never changes. The memory file holds everything the game learns.
const STARTER_FILE = path.join(__dirname, "starter-tree.json");
const MEMORY_FILE = path.join(__dirname, "memory.json");
const MAX_QUESTIONS = 20;

// ---------------------------------------------------------------
// THE BIG IDEA: a decision tree
//
// Every spot in the tree (a "node") is one of two things:
//   1. A question:  { "question": "Is it alive?", "yes": {...}, "no": {...} }
//   2. A guess:     { "guess": "a dog" }
//
// The game starts at the top. Each answer moves it down the "yes"
// branch or the "no" branch. When it lands on a guess, it guesses.
// ---------------------------------------------------------------

// Load the tree. Use memory.json if the game has learned things before.
// Otherwise start fresh from the starter tree.
function loadTree() {
  const file = fs.existsSync(MEMORY_FILE) ? MEMORY_FILE : STARTER_FILE;
  const text = fs.readFileSync(file, "utf8");
  return JSON.parse(text); // turns JSON text into a JavaScript object
}

// Save the tree so the game remembers what it learned next time.
// The "null, 2" part makes the file indented and easy to read.
function saveTree(tree) {
  fs.writeFileSync(MEMORY_FILE, JSON.stringify(tree, null, 2));
}

// Small helper: is this node a guess (a "leaf") or a question?
function isGuess(node) {
  return node.guess !== undefined;
}

// Ask a yes/no question and keep asking until we get y or n.
// Returns true for yes and false for no.
async function askYesNo(rl, prompt) {
  while (true) {
    const answer = (await rl.question(prompt + " (y/n) ")).trim().toLowerCase();
    if (answer === "y" || answer === "yes") return true;
    if (answer === "n" || answer === "no") return false;
    console.log("Please type y or n.");
  }
}

// Ask for some text and keep asking until it is not empty.
async function askText(rl, prompt) {
  while (true) {
    const answer = (await rl.question(prompt + " ")).trim();
    if (answer !== "") return answer;
  }
}

// The game gets the computer's guess wrong. Learn from it.
// We turn the wrong guess node into a new question node with
// the old guess on one side and the player's answer on the other.
async function learn(rl, node) {
  const wrongGuess = node.guess;
  const rightAnswer = await askText(rl, "I give up. What were you thinking of?");
  const newQuestion = await askText(
    rl,
    `Type a yes/no question that tells "${rightAnswer}" apart from "${wrongGuess}":\n>`
  );
  const answerForNew = await askYesNo(rl, `For "${rightAnswer}", what is the answer?`);

  // Change this node in place. Because the parent still points at
  // this same object, the whole tree now includes the new question.
  delete node.guess;
  node.question = newQuestion;
  node.yes = { guess: answerForNew ? rightAnswer : wrongGuess };
  node.no = { guess: answerForNew ? wrongGuess : rightAnswer };

  console.log("Got it. I'll remember that.");
}

// Play one round.
async function playRound(rl, tree) {
  let node = tree; // start at the top of the tree
  let count = 0;   // how many questions we've asked

  // Walk down the tree until we reach a guess.
  while (!isGuess(node)) {
    if (count === MAX_QUESTIONS) {
      console.log("That's 20 questions. You stumped me!");
      return;
    }
    count++;
    const yes = await askYesNo(rl, `Q${count}: ${node.question}`);
    node = yes ? node.yes : node.no; // move down one branch
  }

  // We reached a guess.
  const correct = await askYesNo(rl, `Is it ${node.guess}?`);
  if (correct) {
    console.log(`I got it in ${count} questions!`);
  } else {
    await learn(rl, node);
  }
}

// The main loop: play rounds until the player wants to stop.
async function main() {
  // rl reads what the player types and prints our prompts.
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const tree = loadTree();

  console.log("Welcome to Twenty Questions!");
  console.log("Think of an animal, a thing, or a food, and answer my questions.\n");

  let keepPlaying = true;
  while (keepPlaying) {
    await playRound(rl, tree);
    saveTree(tree); // save after every round so nothing gets lost
    keepPlaying = await askYesNo(rl, "\nPlay again?");
    console.log();
  }

  console.log("Thanks for playing!");
  rl.close();
}

main();
