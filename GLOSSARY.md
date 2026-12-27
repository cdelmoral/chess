# Fog of War Chess

Two players share a chessboard. Each sees the position from their own side’s perspective.

## Language

**Proximity vision**:
The squares immediately beside a friendly piece, including diagonals.

**Movement vision**:
The squares a friendly piece reveals along its movement pattern, including the first blocker on a sliding piece’s path. A pawn with a clear first step from its starting rank sees the second square even when occupied.

**Visible square**:
A square whose current contents a player can see through **proximity vision**, **movement vision** or the presence of their own piece.

**Fog**:
The part of the board whose current contents are hidden from a particular player.

**King capture**:
A move that takes the opposing king. A threat to the king alone is not a **king capture**.
