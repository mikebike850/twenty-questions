# Twenty Questions, learning edition

Think of an animal, food, or object. The computer asks up to 20 questions and then guesses.
It works like the old handheld guessing toys. It picks a new question each turn based on your answers so far, it still wins when you give a wrong answer or two, and it learns from every game.

## How to run it

You need Node.js 18 or newer. Check with `node --version`. Get it at https://nodejs.org.

Open a terminal in this folder and run:

    node game.js

Answer each question with one letter.

| Letter | Answer |
|--------|--------|
| y | Yes |
| n | No |
| p | Probably |
| d | Doubtful |
| s | Sometimes |
| u | Unknown (skips the question) |

## The files

| File | What it does |
|------|--------------|
| game.js | The game. The comments explain each part. |
| starter-knowledge.json | What the game knows at the start: 30 things and 28 questions. |
| memory.json | Created after your first game. Holds everything the game learned. |
| v1-simple-tree/ | The first version, built on a simple yes/no tree. Compare the two. |

Delete memory.json to start over.

## How it works

The game keeps a table. Each row is a thing it knows, like "a dog". Each column is a question. Each cell holds a number from 1 (yes) to -1 (no).

1. Your answers turn into numbers too. Yes is 1, probably is 0.5, and so on.
2. Every thing gets a score based on how close its numbers are to your answers. One wrong answer lowers the right thing's score a little, but doesn't knock it out.
3. The game picks the question that splits the top candidates most evenly. That's why the questions change from game to game.
4. At question 20 it guesses. If it feels very sure, it guesses sooner. If it's wrong at 20, it asks 5 more and tries again.
5. When the game ends, it moves that thing's numbers a little closer to your answers. If it never heard of your thing, it adds a new row. You can also teach it a new question, which adds a new column.

The tree version from before breaks the moment you give one wrong answer. The table version doesn't. That difference is the main lesson here.

## Ideas to try next

1. Show the top 3 candidates after each question so you can watch the game think.
2. Stop asking questions that are almost the same as one already asked.
3. Save win and loss stats to memory.json.
4. Add a "hard mode" that never guesses early.
