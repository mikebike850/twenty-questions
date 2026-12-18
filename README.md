# Twenty Questions, learning edition

Think of an animal, plant, food, rock, metal, or everyday object. The computer asks up to 20 questions and then guesses. It knows about 900 things out of the box.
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
| starter-knowledge.json | What the game knows at the start: 915 things and 139 questions. One thing per line. |
| memory.json | Created after your first game. Holds everything the game learned. |
| v1-simple-tree/ | The first version, built on a simple yes/no tree. Compare the two. |

Delete memory.json to start over.

If you already have a memory.json from older games, you keep it. The game copies in any new things and questions from the starter file the next time you play.

## Add your own things

Make a text file with one thing per line, like this:

    pizza
    taco
    skateboard ramp

Then run:

    node game.js import mylist.txt

A spreadsheet works too. Save it as CSV. The first row needs a column called `word` or `name`. Any column titled with one of the game's questions (like `Is it sweet?`) fills in that answer. These short titles also work: `is_living`, `can_move_on_own`, `can_fly`, `is_edible`, `larger_than_human`, `is_human_made`. Answers can be yes, no, probably, doubtful, or sometimes.

New things start with blank answers, so the game can't pick them out yet. It fills the blanks in as you play. To speed that up, run:

    node game.js teach

Teach mode asks you the 10 most useful questions about each new thing. Type q to stop. Your answers save as you go.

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
2. Import a list of your favorite foods or movie characters, then teach them.
3. Stop asking questions that are almost the same as one already asked.
4. Save win and loss stats to memory.json.
5. Add a "hard mode" that never guesses early.
