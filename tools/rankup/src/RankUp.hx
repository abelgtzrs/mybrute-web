// MyBrute++: the brute for the rank up animation, drawn and moved like the original fight client.
// Loads mini_perso.swf the way LaBrute/fla/client/src/Fighter.hx does, with no weapon, no shield and no pets,
// on a transparent 500x300 stage at the client's 40 fps. The page draws the arenas and the black behind it.
//
// One load plays the whole sequence, so nothing reloads between the arenas:
//   stand idle at the left side (0.5 s) -> run across and off to the right at fight speed -> [black] hidden for 0.8 s
//   -> [arena] jump in like a fight start (st/ComeIn.hx), land in the middle -> hold 0.5 s -> [end]
// Flashvars: gfx (16-part look), mini (mini_perso.swf URL), and the URLs opened at each cue:
//   black (the brute has left: the page cuts to black), arena (the jump starts: the page shows the new arena), end.

class RankUp {

	static inline var SPEED = 20.0;  // run, pixels per frame (st/Leave.hx and st/Move.hx)
	static inline var FLOOR = 235.0; // the brute's feet on the arena floor
	static inline var START = 44.0;  // where it stands before running: the left side (Cs.MARGIN)
	static inline var MID = 250.0;   // the middle, where it lands
	static inline var SX = -20.0;    // ComeIn: start just off-stage (Cs.mcw*0.5 - (Cs.mcw*0.5 + 20))
	static inline var CS = 0.1;      // ComeIn's coef step per frame: 10 frames in the air
	static inline var STAND = 20;    // frames idle before running (0.5 s)
	static inline var DARK = 32;     // frames hidden during the black (0.8 s at 40 fps)
	static inline var HOLD = 20;     // frames after landing (0.5 s)

	var cont : flash.MovieClip;
	var box : Dynamic;
	var gfx : String;
	var chk : Int;
	var cues : Dynamic;
	var step : Int;
	var t : Int;
	var x : Float;
	var z : Float;
	var coef : Float;

	function new( root : flash.MovieClip ) {
		gfx = Reflect.field(flash.Lib._root, "gfx");
		var mini : String = Reflect.field(flash.Lib._root, "mini");
		cues = flash.Lib._root;
		cont = root.createEmptyMovieClip("cont", 1);
		box = cont.createEmptyMovieClip("box", 0);
		cont._visible = false;
		var me = this;
		var loaded = false;
		var mcl = new flash.MovieClipLoader();
		// both events have to arrive before the clip's script is ready (as in Fighter.skinLoaded)
		mcl.onLoadInit = mcl.onLoadComplete = function(_) if( loaded ) me.init() else loaded = true;
		mcl.loadClip(mini, box);
	}

	function init() {
		var parts = gfx.split(";");
		chk = 0;
		for( p in parts ) chk = ((chk * 11) ^ Std.parseInt(p)) & 0x1FFFF; // Fighter.getInfos
		box.gotoAndStop((Std.parseInt(parts[0]) % 2) + 1); // body: male / female (Fighter.initSkin)
		box._xscale = 100;
		step = 0; t = STAND; x = START; z = 0;
		play("normal");
		place();
		cont._visible = true;
		flash.Lib.current.onEnterFrame = update;
	}

	// Fighter.update: change the animation, restart it, then repaint, since the new frame's parts start unpainted
	function play( anim : String ) {
		box.smc.gotoAndStop(anim);
		box.smc.smc.gotoAndPlay(1);
		box._init(gfx, chk);
	}

	// Sprite.updatePos draws the height at half scale (Cs.CZ)
	function place() {
		box._x = x;
		box._y = FLOOR + z * 0.5;
	}

	function cue( name : String ) {
		var url : String = Reflect.field(cues, name);
		if( url != null ) flash.Lib.getURL(url, "_self");
	}

	function update() {
		switch( step ) {
		case 0: // stand
			if( --t <= 0 ) { play("run"); step = 1; }
		case 1: // run off (st/Leave.hx: gone once 60 px past the edge)
			x += SPEED;
			place();
			if( x > 500 + 60 ) { cont._visible = false; cue("black"); step = 2; t = DARK; }
		case 2: // black
			if( --t <= 0 ) {
				coef = 0; x = SX; z = -100;
				play("normal");
				place();
				cont._visible = true;
				cue("arena");
				step = 3;
			}
		case 3: // jump in (st/ComeIn.hx)
			coef = Math.min(coef + CS, 1);
			x = SX * (1 - coef) + MID * coef;
			z = -Math.cos(coef * 1.57) * 100;
			place();
			if( coef == 1 ) { play("land"); step = 4; t = HOLD; }
		case 4: // hold
			if( --t <= 0 ) { cue("end"); step = 5; }
		}
	}

	static var inst : RankUp;
	static function main() {
		inst = new RankUp(flash.Lib.current);
	}
}
