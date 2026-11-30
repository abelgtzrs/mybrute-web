// MyBrute++: one brute drawn by the original mini_perso.swf (the small fight sprite), standing idle.
// Loads mini_perso.swf the way LaBrute/fla/client/src/Fighter.hx does, with no weapon, no shield and no pets,
// on a small transparent stage at the client's 40 fps.
// Flashvars: gfx (16-part look), mini (mini_perso.swf URL). The page mirrors the player to face the other way.

class MiniView {

	static inline var W = 70.0; // stage width (build.sh -swf-header)
	static inline var FLOOR = 84.0; // the brute's feet

	static function main() {
		var root = flash.Lib.current;
		var gfx : String = Reflect.field(flash.Lib._root, "gfx");
		var mini : String = Reflect.field(flash.Lib._root, "mini");
		// the sprite goes in a holder that is placed, as the client places the fighter's root clip
		var cont : flash.MovieClip = root.createEmptyMovieClip("cont", 1);
		var box : Dynamic = cont.createEmptyMovieClip("box", 0);
		cont._visible = false;
		var loaded = false;
		var mcl = new flash.MovieClipLoader();
		var init = function() {
			var parts = gfx.split(";");
			var chk = 0;
			for( p in parts ) chk = ((chk * 11) ^ Std.parseInt(p)) & 0x1FFFF; // Fighter.getInfos
			box.gotoAndStop((Std.parseInt(parts[0]) % 2) + 1); // body: male / female (Fighter.initSkin)
			cont._x = W * 0.5;
			cont._y = FLOOR;
			// Fighter.update: change the animation, restart it, then repaint (the new frame's parts start unpainted)
			box.smc.gotoAndStop("normal");
			box.smc.smc.gotoAndPlay(1);
			box._init(gfx, chk);
			cont._visible = true;
		};
		// both events have to arrive before the clip's script is ready (as in Fighter.skinLoaded)
		mcl.onLoadInit = mcl.onLoadComplete = function(_) if( loaded ) init() else loaded = true;
		mcl.loadClip(mini, box);
	}
}
