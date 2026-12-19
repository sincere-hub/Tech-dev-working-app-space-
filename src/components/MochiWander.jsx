
import { useState } from "react";

const moods = [
  "lost",
  "playful",
  "dance",
  "stretch",
  "shy"
];

export default function MochiWander() {

  const [mood, setMood] = useState("lost");

  function nextMood(event) {

    if (
      event.target !== event.currentTarget ||
      !event.animationName.startsWith("td-m8-roam")
    ) return;

    const random = Math.random();

    setMood(previous => {

      const choices = moods.filter(
        item => item !== previous
      );

      return choices[
        Math.floor(random * choices.length)
      ];

    });

  }

  return (

    <div
      key={mood}
      className="td-m8-stage"
      data-mood={mood}
      aria-hidden="true"
    >

      <div
        className="td-m8-actor"
        onAnimationIteration={nextMood}
      >

        <span className="td-m8-shadow"/>

        <div className="td-m8-pose">

          <span className="td-m8-leg left"/>
          <span className="td-m8-leg right"/>

          <span className="td-m8-arm left"/>
          <span className="td-m8-arm right"/>

          <MochiCloud/>

          <span className="td-m8-confused">?</span>

        </div>

      </div>

      <span className="td-m8-message">
        ✓ All clear!
      </span>

    </div>

  );

}

export function MochiCloud(){return (<div className="td-m8-cloud">

            <span className="td-m8-puff a"/>
            <span className="td-m8-puff b"/>
            <span className="td-m8-puff c"/>

            <span className="td-m8-torso"/>

            <div className="td-m8-face">

              <span className="td-m8-eye left"/>
              <span className="td-m8-eye right"/>

              <span className="td-m8-cheek left"/>
              <span className="td-m8-cheek right"/>

              <span className="td-m8-smile"/>

            </div>

          </div>);}
