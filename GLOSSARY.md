# Fog of War Chess

Two players share a chessboard. Each sees the position from their own side’s perspective.

## Language

**Proximity vision**:
The squares immediately beside a friendly piece, including diagonals.

**Movement vision**:
The squares a friendly piece can reach from its current position.

**Visible square**:
A square whose current contents a player can see through **proximity vision**, **movement vision** or the presence of their own piece.

**Fog**:
The part of the board whose current contents are hidden from a particular player.

**King capture**:
A move that takes the opposing king. A threat to the king alone is not a **king capture**.

**Seat**:
One of the two places in a game, reserved for a player from the moment they create or join it. A player keeps their seat through a refresh or brief disconnection.

**Invitation link**:
A private link that lets a friend review the game settings and claim the second **seat** by joining.

**Time control**:
The agreed amount of time each player has for all their moves, or untimed play.

**Victory by abandonment**:
A win claimed by a connected player after their opponent has been disconnected for two consecutive minutes.

**Abandoned game**:
An unfinished game that expired without a winner. Neither player claimed **victory by abandonment**.

**Replay**:
A move-by-move view of the entire board without **fog**, available to both players after the game ends.

**Rematch**:
A new game both players agree to play with colors swapped and the same **time control**. Each game has its own **invitation link** and **replay**.
