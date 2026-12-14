# Architecture

## Summary

*At most five lines: the main parts and how a request moves through them. Example: "A React app calls a Django API, which stores everything in PostgreSQL."*

## How the parts fit

*What each part of the stack does for the others. The versions and commands stay in `CLAUDE.md`. Example: "The API serves no screens. The built UI is static files on their own host."*

## The code

*The folders below the top-level ones that `CLAUDE.md` lists, each with what it holds. Example: "`apps/api/bookings/`: bookings, their slots and the cancellation rules."*

## How data moves

*The main paths data takes, as a Mermaid diagram or numbered steps, including jobs on a timer and calls to outside systems. Example: "Every night at 02:00 a job marks the day's missed bookings as no-shows."*

## Where the data rules live

*Where the schema, the API contracts and the generated types sit in code, and what the data means where the code cannot say it. Example: "Models in `apps/api/*/models.py`. `imported_note` holds the old system's text exactly as imported."*
