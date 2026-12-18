import Phaser from "phaser";
import { Actors, preload } from "./actors";
import { Duel } from "./duel";
const params = new URLSearchParams(location.search);
const duel = new Duel(params.has("reverse")),
  keys = new Set<string>(),
  trace: unknown[] = [];
const prompt = document.querySelector("article")!;
let playing = false,
  actors: Actors,
  debt = 0;
function hud() {
  for (const [index, hp] of [duel.player.hp, duel.boss.hp].entries()) {
    document.querySelectorAll("small")[index].textContent = hp + "%";
    document.querySelectorAll("i")[index].style.width = hp + "%";
  }
  document.querySelector("#score")!.textContent =
    `${Math.floor(duel.tick / 60)} s · Phase I`;
}
new Phaser.Game({
  parent: "arena",
  width: 1280,
  height: 720,
  type: Phaser.AUTO,
  banner: false,
  scene: {
    preload(this: Phaser.Scene) {
      preload(this);
    },
    create(this: Phaser.Scene) {
      actors = new Actors(this);
      actors.draw(duel);
      hud();
      if (params.has("trace")) Object.assign(window, { duel, trace });
      onkeydown = (e) => {
        if (e.code === "Enter") {
          playing = true;
          prompt.hidden = true;
        }
        keys.add(e.code);
      };
      onkeyup = (e) => keys.delete(e.code);
    },
    update(_: number, dt: number) {
      if (!playing) return;
      debt += dt * 60;
      while (debt >= 1000) {
        debt -= 1000;
        duel.step(keys);
        if (params.has("trace"))
          trace.push(
            structuredClone({
              tick: duel.tick,
              player: duel.player,
              boss: duel.boss,
            }),
          );
      }
      actors.draw(duel);
      hud();
    },
  },
});
