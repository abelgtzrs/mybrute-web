// MyBrute++: one brute drawn by the original mini_perso.swf (the small fight sprite).
// Loads mini_perso.swf the way LaBrute/fla/client/src/Fighter.hx does, with no weapon, no shield and no pets,
// on a small transparent stage at the client's 40 fps.
// Flashvars: gfx (16-part look), mini (mini_perso.swf URL),
//   anim (a mini_perso label, e.g. normal, run, win; or "train": train0 then train1; default normal),
//   brute (1 = fierce brute: the red-to-blue shade the client draws every frame, part/Shade.hx),
//   wid (weapon in hand: the _Weapons index, 0 = HANDS), shield (1 = carries a shield),
//   loop (0 = stop on the last frame; default 1), speed (frames of animation per stage frame, e.g. 0.5 or 2; default 1).
// The page mirrors the player to face the other way.

import mt.bumdum.Lib;

class MiniView {

	static inline var W = 130.0; // stage width (build.sh -swf-header)
	static inline var FLOOR = 84.0; // the brute's feet
	static inline var SHADE_LIFE = 7; // Shade: length, frames
	static inline var SHADE_FADE = 10; // Part: fadeLimit, frames

	static var cont : flash.MovieClip;
	static var box : Dynamic;
	static var gfx : String;
	static var chk : Int;
	static var seq : Array<String>; // the animations to play in turn (one for a plain label)
	static var cur : Int;
	static var frame : Int; // the frame we show in the current animation (we step it ourselves, for speed and looping)
	static var acc : Float; // animation frames owed at this speed
	static var speed : Float;
	static var loop : Bool;
	static var done : Bool;
	static var wid : Int;
	static var hasShield : Bool;
	static var shades : Array<{ mc : flash.MovieClip, bmp : flash.display.BitmapData, t : Float }>;
	static var depth : Int;

	static function main() {
		var root = flash.Lib.current;
		gfx = Reflect.field(flash.Lib._root, "gfx");
		var mini : String = Reflect.field(flash.Lib._root, "mini");
		var anim : String = Reflect.field(flash.Lib._root, "anim");
		if( anim == null || anim == "" ) anim = "normal";
		seq = anim == "train" ? ["train0", "train1"] : [anim];
		var brute = Reflect.field(flash.Lib._root, "brute") == "1";
		wid = Std.parseInt(Reflect.field(flash.Lib._root, "wid"));
		if( wid == null || wid < 0 ) wid = 0;
		hasShield = Reflect.field(flash.Lib._root, "shield") == "1";
		loop = Reflect.field(flash.Lib._root, "loop") != "0";
		speed = Std.parseFloat(Reflect.field(flash.Lib._root, "speed"));
		if( Math.isNaN(speed) || speed <= 0 ) speed = 1;
		acc = 0;
		done = false;
		shades = [];
		depth = 10;
		// the sprite goes in a holder that is placed, as the client places the fighter's root clip
		cont = root.createEmptyMovieClip("cont", 1);
		box = cont.createEmptyMovieClip("box", 0);
		cont._visible = false;
		var loaded = false;
		var mcl = new flash.MovieClipLoader();
		var init = function() {
			var parts = gfx.split(";");
			chk = 0;
			for( p in parts ) chk = ((chk * 11) ^ Std.parseInt(p)) & 0x1FFFF; // Fighter.getInfos
			Reflect.setField(box, "_wid", wid); // set before the body frame, as Fighter.init does
			box.gotoAndStop((Std.parseInt(parts[0]) % 2) + 1); // body: male / female (Fighter.initSkin)
			cont._x = W * 0.5;
			cont._y = FLOOR;
			cur = 0;
			play(seq[0]);
			cont._visible = true;
			root.onEnterFrame = function() {
				acc += speed;
				while( acc >= 1 && !done ) { acc -= 1; step(); }
				box.smc.smc.stop(); // a frame script must not set it playing on its own
				if( brute ) shade(root);
				fadeShades();
			};
		};
		// both events have to arrive before the clip's script is ready (as in Fighter.skinLoaded)
		mcl.onLoadInit = mcl.onLoadComplete = function(_) if( loaded ) init() else loaded = true;
		mcl.loadClip(mini, box);
	}

	// Fighter.update: change the animation, restart it, then repaint (the new frame's parts start unpainted)
	static function play( anim : String ) {
		Reflect.setField(box, "_wid", wid); // Fighter.setWeapon
		Reflect.setField(box.smc, "_sid", hasShield); // Fighter.initSkin: SHIELD
		// "normal" is the clip's first frame, built before the weapon and shield were set: leave it and come back
		// so its parts are rebuilt and pick them up
		box.smc.gotoAndStop(anim == "run" ? "win" : "run");
		box.smc.gotoAndStop(anim);
		box.smc.smc.gotoAndStop(1);
		box._init(gfx, chk);
		frame = 1;
	}

	// one frame on; at the end, the next animation of the sequence, then back to the first (loop) or hold the last frame
	static function step() {
		var mc = box.smc.smc;
		if( frame < mc._totalframes ) {
			frame++;
			mc.gotoAndStop(frame);
		} else if( cur < seq.length - 1 ) {
			cur++;
			play(seq[cur]);
		} else if( loop ) {
			cur = 0;
			play(seq[0]);
		} else {
			done = true;
		}
	}

	// part/Shade.hx: a snapshot of the brute laid over it, tinted from red to blue as it fades
	static function shade( root : flash.MovieClip ) {
		var b = cont.getBounds(cont);
		var w = Std.int(b.xMax - b.xMin) + 1, h = Std.int(b.yMax - b.yMin) + 1;
		if( w < 2 || h < 2 ) return;
		var bmp = new flash.display.BitmapData(w, h, true, 0x00FF0000);
		var m = new flash.geom.Matrix();
		m.translate(-b.xMin, -b.yMin);
		bmp.draw(cont, m);
		depth = depth >= 1000 ? 10 : depth + 1;
		var mc = root.createEmptyMovieClip("shade" + depth, depth);
		mc.attachBitmap(bmp, 0);
		mc._x = cont._x + b.xMin;
		mc._y = cont._y + b.yMin;
		shades.push({ mc : mc, bmp : bmp, t : SHADE_LIFE + 0.0 });
	}

	static function fadeShades() {
		for( s in shades.copy() ) {
			s.t -= 1;
			if( s.t <= 0 ) {
				s.bmp.dispose();
				s.mc.removeMovieClip();
				shades.remove(s);
				continue;
			}
			Col.setPercentColor(s.mc, 50, Col.mergeCol(0xFF0000, 0x0000FF, s.t / SHADE_LIFE));
			s.mc._alpha = s.t / SHADE_FADE * 100;
		}
	}
}
