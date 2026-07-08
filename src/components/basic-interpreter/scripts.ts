export const CREDITS_BAS = `
10 PRINT CHR$(147)
20 PRINT "================================"
30 PRINT ""
40 PRINT "  PRODUCED BY"
50 PRINT ""
60 PRINT "  MOJAWORK STUDIOS"
70 PRINT ""
80 PRINT "  PROGRAMMED IN"
90 PRINT "  COMMODORE 64 BASIC V2"
100 PRINT ""
110 PRINT "================================"
120 PRINT ""
130 PRINT "  PRESS RUN TO REPLAY"
140 END
`.trim();

export const PACMAN_BAS = `
10 REM FILL THE SCREEN WITH DOTS, THEN EAT THEM ALL
20 PRINT CHR$(147);
30 FOR R=0 TO 24
40 FOR C=0 TO 39:POKE 1024+R*40+C,46:NEXT
50 T=TI
55 IF TI<T+3 THEN 55
60 NEXT R
70 REM PACMAN EATS ROW BY ROW (SNAKE PATH, CHOMPING)
80 M=0
90 FOR R=0 TO 24
100 FOR X=0 TO 39
110 C=X:IF R-INT(R/2)*2=1 THEN C=39-X
120 A=1024+R*40+C
130 POKE A,81+M*6:M=1-M
140 T=TI
145 IF TI<T+2 THEN 145
150 POKE A,32
160 NEXT X
170 NEXT R
180 END
`.trim();

// Keep these inline copies in sync with basic-scripts/*.bas (the files are
// the source of truth; they are also served for the src/hot-reload demo).
export const MAZE_BAS = `
10 PRINT CHR$(147)
20 PRINT CHR$(205.5+RND(1));
30 GOTO 20
`.trim();

export const GUESS_BAS = `
10 PRINT CHR$(147);"GUESS MY NUMBER (1-100)"
20 N=INT(RND(1)*100)+1:T=0
30 INPUT "YOUR GUESS";G
40 T=T+1
50 IF G<N THEN PRINT "TOO LOW":GOTO 30
60 IF G>N THEN PRINT "TOO HIGH":GOTO 30
70 PRINT "GOT IT IN";T;"TRIES!"
80 END
`.trim();

export const COLORS_BAS = `
10 PRINT CHR$(147)
20 FOR C=0 TO 15
30 POKE 53280,C
40 PRINT CHR$(18);"COLOR";C;CHR$(146)
50 FOR D=1 TO 200:NEXT D
60 NEXT C
70 POKE 53280,14
80 PRINT "DONE"
90 END
`.trim();

export const SCRIPTS = [
  { name: 'Credits', script: CREDITS_BAS },
  { name: 'Pacman', script: PACMAN_BAS },
  { name: 'Maze', script: MAZE_BAS },
  { name: 'Guess', script: GUESS_BAS },
  { name: 'Colors', script: COLORS_BAS },
];
