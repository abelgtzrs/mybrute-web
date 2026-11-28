// MyBrute++: the brute for the rank up animation, drawn and moved like the original fight client.
// Loads mini_perso.swf the way LaBrute/fla/client/src/Fighter.hx does, with no weapon, no shield and no pets,
// on a transparent 500x300 stage at the client's 40 fps. The page draws the arena behind it.
//
// Flashvars: gfx (16-part look), mini (mini_perso.swf URL), pass ("out" or "in"), end (URL called once when done).
//   out: runs right from near the left edge until it has left the stage.
//   in:  jumps in from off-stage left like a fight start (st/ComeIn.hx), lands in the middle, holds half a second.

class RankUp {

	static inline var SPEED = 3.75;  // run, pixels per frame at 40 fps
	static inline var FLOOR = 235.0; // the brute's feet on the arena floor
	static inline var SX = -20.0;    // ComeIn: start just off-stage (Cs.mcw*0.5 - (Cs.mcw*0.5 + 20))
	static inline var TX = 250.0;    // where it lands (the middle)
	static inline var CS = 0.1;      // ComeIn's coef step per frame: 10 frames in the air
	static inline var HOLD = 20;     // frames after landing (0.5 s)

	var box : Dynamic;
	var gfx : String;
	var chk : Int;
	var pass : String;
	var end : String;
	var x : Float;
	var coef : Float;
	var hold : Int;
	var done : Bool;

	function new( root : flash.MovieClip ) {
		gfx = Reflect.field(flash.Lib._root, "gfx");
		var mini : String = Reflect.field(flash.Lib._root, "mini");
		pass = Reflect.field(flash.Lib._root, "pass");
		end = Reflect.field(flash.Lib._root, "end");
		x = if( pass == "in" ) SX else 60;
		coef = 0;
		hold = HOLD;
		done = false;

		var cont = root.createEmptyMovieClip("cont", 1);
		box = cont.createEmptyMovieClip("box", 0);
		cont._visible = false;
		var me = this;
		var loaded = false;
		var mcl = new flash.MovieClipLoader();
		// both events have to arrive before the clip's script is ready (as in Fighter.skinLoaded)
		mcl.onLoadInit = mcl.onLoadComplete = function(_) if( loaded ) me.init(cont) else loaded = true;
		mcl.loadClip(mini, box);
	}

	function init( cont : flash.MovieClip ) {
		var parts = gfx.split(";");
		chk = 0;
		for( p in parts ) chk = ((chk * 11) ^ Std.parseInt(p)) & 0x1FFFF; // Fighter.getInfos
		box.gotoAndStop((Std.parseInt(parts[0]) % 2) + 1); // body: male / female (Fighter.initSkin)
		box._xscale = 100;
		play(if( pass == "in" ) "normal" else "run");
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

	// ComeIn: x eases from SX to TX while the height falls along -cos; Sprite.updatePos draws z at half scale
	function place() {
		var z = 0.0;
		if( pass == "in" ) {
			x = SX * (1 - coef) + TX * coef;
			z = -Math.cos(coef * 1.57) * 100;
		}
		box._x = x;
		box._y = FLOOR + z * 0.5;
	}

	function update() {
		if( done ) return;
		if( pass == "in" ) {
			if( coef < 1 ) {
				coef = Math.min(coef + CS, 1);
				place();
				if( coef == 1 ) play("land");
			} else if( --hold <= 0 ) finish();
			return;
		}
		x += SPEED;
		place();
		if( x > 540 ) finish();
	}

	function finish() {
		done = true;
		if( end != null ) flash.Lib.getURL(end, "_self");
	}

	static var inst : RankUp;
	static function main() {
		inst = new RankUp(flash.Lib.current);
	}
}
