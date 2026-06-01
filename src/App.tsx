import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";

type Lane = 0 | 1 | 2;
type FloatingKind = "hit" | "love" | "star";
type EntityKind = "person" | "heart" | "star";

type FloatingMessage = {
  id: number;
  text: string;
  kind: FloatingKind;
};

type ObstacleEvent = {
  time: number;
  lane: Lane;
  kind: EntityKind;
};

type RunnerEntity = {
  id: number;
  lane: Lane;
  kind: EntityKind;
  spawnedAt: number;
  duration: number;
  progress: number;
  checked: boolean;
};

const INITIAL_LOVE_HEARTS = 5;
const MAX_LOVE_HEARTS = 8;
const INITIAL_LANE: Lane = 1;
const LOVE_GAIN_SECONDS = 2.2;
const LOVE_GAIN_AMOUNT = 0.25;
const OBSTACLE_LOOP_SECONDS = 9;
const ENTITY_DURATION_SECONDS = 2.55;
const HIT_PROGRESS = 0.76;
const OBSTACLE_SCHEDULE: ObstacleEvent[] = [
  { time: 0.25, lane: 1, kind: "person" },
  { time: 1.15, lane: 0, kind: "heart" },
  { time: 2.05, lane: 2, kind: "person" },
  { time: 3.05, lane: 1, kind: "star" },
  { time: 4.05, lane: 0, kind: "person" },
  { time: 5.0, lane: 2, kind: "heart" },
  { time: 6.0, lane: 1, kind: "person" },
  { time: 7.05, lane: 0, kind: "star" },
  { time: 8.0, lane: 2, kind: "person" },
];
const gameplayImageSrc = `${import.meta.env.BASE_URL}assets/gameplay.jpg`;
const successImageSrc = `${import.meta.env.BASE_URL}assets/success.jpg`;
const playerClipSrc = `${import.meta.env.BASE_URL}assets/couple-bike.png?v=2`;

const clampLane = (value: number): Lane => {
  if (value <= 0) {
    return 0;
  }

  if (value >= 2) {
    return 2;
  }

  return 1;
};

const roundedHeartValue = (value: number): number => Number(value.toFixed(2));

export default function App() {
  return (
    <main className="app-shell" aria-label="Pedal Together game">
      <GameFrame />
    </main>
  );
}

function GameFrame() {
  const [loveHearts, setLoveHearts] = useState(INITIAL_LOVE_HEARTS);
  const maxLoveHearts = MAX_LOVE_HEARTS;
  const [lane, setLane] = useState<Lane>(INITIAL_LANE);
  const [isComplete, setIsComplete] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [distance, setDistance] = useState(0);
  const [hitCooldown, setHitCooldown] = useState(false);
  const [floatingMessages, setFloatingMessages] = useState<FloatingMessage[]>([]);
  const [runnerEntities, setRunnerEntities] = useState<RunnerEntity[]>([]);
  const [impactKey, setImpactKey] = useState(0);
  const [lovePulseKey, setLovePulseKey] = useState(0);

  const animationFrameRef = useRef<number | null>(null);
  const lastTimestampRef = useRef<number | null>(null);
  const gameClockRef = useRef(0);
  const loveTimerRef = useRef(0);
  const distanceRef = useRef(0);
  const distanceCommitTimerRef = useRef(0);
  const laneRef = useRef<Lane>(INITIAL_LANE);
  const completeRef = useRef(false);
  const pausedRef = useRef(false);
  const hitCooldownRef = useRef(false);
  const obstacleCycleRef = useRef(0);
  const firedObstacleTimesRef = useRef<ReadonlySet<string>>(new Set());
  const runnerEntitiesRef = useRef<ReadonlyArray<RunnerEntity>>([]);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const timeoutRefs = useRef<ReadonlyArray<number>>([]);
  const nextFloatingIdRef = useRef(1);
  const nextEntityIdRef = useRef(1);

  useEffect(() => {
    laneRef.current = lane;
  }, [lane]);

  useEffect(() => {
    completeRef.current = isComplete;
  }, [isComplete]);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    if (loveHearts >= maxLoveHearts && !isComplete) {
      setIsComplete(true);
    }
  }, [isComplete, loveHearts, maxLoveHearts]);

  useEffect(() => {
    return () => {
      timeoutRefs.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, []);

  const registerTimeout = useCallback((callback: () => void, delay: number) => {
    const timeoutId = window.setTimeout(() => {
      callback();
      timeoutRefs.current = timeoutRefs.current.filter((id) => id !== timeoutId);
    }, delay);

    timeoutRefs.current = [...timeoutRefs.current, timeoutId];
  }, []);

  const addFloatingMessage = useCallback(
    (text: string, kind: FloatingKind) => {
      const message: FloatingMessage = {
        id: nextFloatingIdRef.current,
        text,
        kind,
      };

      nextFloatingIdRef.current += 1;
      setFloatingMessages((currentMessages) => [...currentMessages, message]);
      registerTimeout(() => {
        setFloatingMessages((currentMessages) =>
          currentMessages.filter((currentMessage) => currentMessage.id !== message.id),
        );
      }, 1050);
    },
    [registerTimeout],
  );

  const moveLane = useCallback((direction: -1 | 1) => {
    if (completeRef.current) {
      return;
    }

    setLane((currentLane) => clampLane(currentLane + direction));
  }, []);

  const resetGame = useCallback(() => {
    setLoveHearts(INITIAL_LOVE_HEARTS);
    setLane(INITIAL_LANE);
    setIsComplete(false);
    setIsPaused(false);
    setDistance(0);
    setHitCooldown(false);
    setFloatingMessages([]);
    setRunnerEntities([]);
    setImpactKey(0);
    setLovePulseKey(0);

    laneRef.current = INITIAL_LANE;
    completeRef.current = false;
    pausedRef.current = false;
    hitCooldownRef.current = false;
    gameClockRef.current = 0;
    loveTimerRef.current = 0;
    distanceRef.current = 0;
    distanceCommitTimerRef.current = 0;
    lastTimestampRef.current = null;
    obstacleCycleRef.current = 0;
    firedObstacleTimesRef.current = new Set();
    runnerEntitiesRef.current = [];
  }, []);

  const triggerHit = useCallback(() => {
    if (hitCooldownRef.current || completeRef.current) {
      return;
    }

    hitCooldownRef.current = true;
    setHitCooldown(true);
    setImpactKey((currentKey) => currentKey + 1);
    setLoveHearts((currentLove) => Math.max(0, roundedHeartValue(currentLove - 1)));
    addFloatingMessage("-1 heart", "hit");

    registerTimeout(() => {
      hitCooldownRef.current = false;
      setHitCooldown(false);
    }, 780);
  }, [addFloatingMessage, registerTimeout]);

  const triggerLoveGain = useCallback((amount = LOVE_GAIN_AMOUNT, text = "+love") => {
    if (completeRef.current) {
      return;
    }

    setLovePulseKey((currentKey) => currentKey + 1);
    setLoveHearts((currentLove) =>
      Math.min(MAX_LOVE_HEARTS, roundedHeartValue(currentLove + amount)),
    );
    addFloatingMessage(text, text === "+star" ? "star" : "love");
  }, [addFloatingMessage]);

  const spawnRunnerEntity = useCallback((event: ObstacleEvent, now: number) => {
    const entity: RunnerEntity = {
      id: nextEntityIdRef.current,
      lane: event.lane,
      kind: event.kind,
      spawnedAt: now,
      duration: ENTITY_DURATION_SECONDS,
      progress: 0,
      checked: false,
    };

    nextEntityIdRef.current += 1;
    const nextEntities = [...runnerEntitiesRef.current, entity];
    runnerEntitiesRef.current = nextEntities;
    setRunnerEntities(nextEntities);
  }, []);

  const advanceRunnerEntities = useCallback(
    (now: number) => {
      const nextEntities = runnerEntitiesRef.current
        .map((entity) => {
          const progress = Math.min(1.14, (now - entity.spawnedAt) / entity.duration);
          const shouldCheck = !entity.checked && progress >= HIT_PROGRESS;
          const nextEntity = { ...entity, progress, checked: entity.checked || shouldCheck };

          if (shouldCheck && entity.lane === laneRef.current) {
            if (entity.kind === "person") {
              triggerHit();
            } else if (entity.kind === "star") {
              triggerLoveGain(0.35, "+star");
            } else {
              triggerLoveGain(0.5, "+love");
            }
          }

          return nextEntity;
        })
        .filter((entity) => entity.progress < 1.08);

      runnerEntitiesRef.current = nextEntities;
      setRunnerEntities(nextEntities);
    },
    [triggerHit, triggerLoveGain],
  );

  const runObstacleEvents = useCallback(
    (cycleTime: number, cycleIndex: number, now: number) => {
      if (cycleIndex !== obstacleCycleRef.current) {
        obstacleCycleRef.current = cycleIndex;
        firedObstacleTimesRef.current = new Set();
      }

      OBSTACLE_SCHEDULE.forEach((obstacle) => {
        const obstacleKey = `${cycleIndex}-${obstacle.time}-${obstacle.lane}-${obstacle.kind}`;

        if (cycleTime < obstacle.time || firedObstacleTimesRef.current.has(obstacleKey)) {
          return;
        }

        firedObstacleTimesRef.current = new Set([
          ...firedObstacleTimesRef.current,
          obstacleKey,
        ]);
        spawnRunnerEntity(obstacle, now);
      });
    },
    [spawnRunnerEntity],
  );

  useEffect(() => {
    const tick = (timestamp: number) => {
      const previousTimestamp = lastTimestampRef.current ?? timestamp;
      const deltaSeconds = Math.min((timestamp - previousTimestamp) / 1000, 0.08);
      lastTimestampRef.current = timestamp;

      if (!pausedRef.current && !completeRef.current) {
        gameClockRef.current += deltaSeconds;
        loveTimerRef.current += deltaSeconds;
        distanceRef.current += deltaSeconds * 9.5;
        distanceCommitTimerRef.current += deltaSeconds;

        while (loveTimerRef.current >= LOVE_GAIN_SECONDS) {
          loveTimerRef.current -= LOVE_GAIN_SECONDS;
          triggerLoveGain();
        }

        if (distanceCommitTimerRef.current >= 0.18) {
          distanceCommitTimerRef.current = 0;
          setDistance(Math.floor(distanceRef.current));
        }

        const cycleIndex = Math.floor(gameClockRef.current / OBSTACLE_LOOP_SECONDS);
        const cycleTime = gameClockRef.current % OBSTACLE_LOOP_SECONDS;
        runObstacleEvents(cycleTime, cycleIndex, gameClockRef.current);
        advanceRunnerEntities(gameClockRef.current);
      }

      animationFrameRef.current = window.requestAnimationFrame(tick);
    };

    animationFrameRef.current = window.requestAnimationFrame(tick);

    return () => {
      if (animationFrameRef.current !== null) {
        window.cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [advanceRunnerEntities, runObstacleEvents, triggerLoveGain]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();

      if (key === "arrowleft" || key === "a") {
        event.preventDefault();
        moveLane(-1);
        return;
      }

      if (key === "arrowright" || key === "d") {
        event.preventDefault();
        moveLane(1);
        return;
      }

      if (key === "r") {
        event.preventDefault();
        resetGame();
        return;
      }

      if (key === " ") {
        event.preventDefault();
        setIsPaused((currentPaused) => !currentPaused);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [moveLane, resetGame]);

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const startPoint = pointerStartRef.current;
    pointerStartRef.current = null;

    if (!startPoint || isComplete) {
      return;
    }

    const deltaX = event.clientX - startPoint.x;
    const deltaY = event.clientY - startPoint.y;
    const movementIsSwipe = Math.abs(deltaX) > 34 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2;

    if (movementIsSwipe) {
      moveLane(deltaX > 0 ? 1 : -1);
      return;
    }

    const bounds = event.currentTarget.getBoundingClientRect();
    const tapX = event.clientX - bounds.left;

    if (tapX < bounds.width * 0.42) {
      moveLane(-1);
    }

    if (tapX > bounds.width * 0.58) {
      moveLane(1);
    }
  };

  return (
    <section
      className={["game-frame", hitCooldown ? "game-frame--impact" : ""].join(" ")}
      aria-label={`Pedal Together. Lane ${lane + 1}. Love ${loveHearts} of ${maxLoveHearts}. Distance ${distance} meters.`}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <GameImage src={gameplayImageSrc} alt="Pedal Together active cycling gameplay" active={!isComplete} />
      <GameImage src={successImageSrc} alt="Pedal Together love complete success screen" active={isComplete} success />
      {!isComplete ? <SubwayRunnerLayer entities={runnerEntities} lane={lane} /> : null}
      {!isComplete ? <DynamicLoveBar loveHearts={loveHearts} maxLoveHearts={maxLoveHearts} /> : null}
      <OverlayEffects
        floatingMessages={floatingMessages}
        impactKey={impactKey}
        lovePulseKey={lovePulseKey}
        isComplete={isComplete}
      />
      <LaneControls lane={lane} isComplete={isComplete} />
      {isComplete ? <RestartMiniButton onRestart={resetGame} /> : null}
    </section>
  );
}

function DynamicLoveBar({
  loveHearts,
  maxLoveHearts,
}: {
  loveHearts: number;
  maxLoveHearts: number;
}) {
  const filledHearts = Math.floor(loveHearts);

  return (
    <div className="dynamic-love" aria-hidden="true">
      {Array.from({ length: maxLoveHearts }, (_, index) => (
        <span className={index < filledHearts ? "dynamic-heart dynamic-heart--full" : "dynamic-heart"} key={index}>
          ♥
        </span>
      ))}
    </div>
  );
}

function SubwayRunnerLayer({
  entities,
  lane,
}: {
  entities: RunnerEntity[];
  lane: Lane;
}) {
  return (
    <div className="runner-layer" aria-hidden="true">
      <div className="runner-road">
        <span className="road-line road-line--left" />
        <span className="road-line road-line--right" />
      </div>
      {entities.map((entity) => (
        <RunnerEntityView entity={entity} key={entity.id} />
      ))}
      <BicyclePlayer lane={lane} />
    </div>
  );
}

function RunnerEntityView({ entity }: { entity: RunnerEntity }) {
  const laneLeft = [29, 50, 71][entity.lane];
  const top = 19 + entity.progress * 61;
  const scale = 0.42 + entity.progress * 0.78;
  const opacity = entity.progress > 1 ? 0 : 1;

  return (
    <div
      className={`runner-entity runner-entity--${entity.kind}`}
      style={
        {
          "--entity-left": `${laneLeft}%`,
          "--entity-top": `${top}%`,
          "--entity-scale": scale,
          "--entity-opacity": opacity,
          "--entity-depth": Math.round(entity.progress * 8),
        } as CSSProperties
      }
    >
      {entity.kind === "person" ? <Pedestrian /> : null}
      {entity.kind === "heart" ? <span className="collectible collectible--heart">♥</span> : null}
      {entity.kind === "star" ? <span className="collectible collectible--star">★</span> : null}
    </div>
  );
}

function Pedestrian() {
  return (
    <span className="pedestrian">
      <span className="pedestrian__head" />
      <span className="pedestrian__body" />
      <span className="pedestrian__legs" />
    </span>
  );
}

function BicyclePlayer({ lane }: { lane: Lane }) {
  return (
    <div className={`bicycle-player bicycle-player--lane-${lane}`}>
      <span className="player-lane-glow" />
      <img
        className="bicycle-player__clip"
        src={playerClipSrc}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      <span className="player-lane-ring" />
    </div>
  );
}

function GameImage({
  src,
  alt,
  active,
  success = false,
}: {
  src: string;
  alt: string;
  active: boolean;
  success?: boolean;
}) {
  return (
    <img
      className={[
        "game-art",
        active ? "game-art--active" : "",
        success ? "game-art--success" : "game-art--gameplay",
      ].join(" ")}
      src={src}
      alt={alt}
      draggable={false}
    />
  );
}

function OverlayEffects({
  floatingMessages,
  impactKey,
  lovePulseKey,
  isComplete,
}: {
  floatingMessages: FloatingMessage[];
  impactKey: number;
  lovePulseKey: number;
  isComplete: boolean;
}) {
  return (
    <>
      {impactKey > 0 ? <div key={`impact-${impactKey}`} className="impact-flash" /> : null}
      {lovePulseKey > 0 && !isComplete ? (
        <div key={`love-${lovePulseKey}`} className="love-pulse" />
      ) : null}
      {!isComplete ? <div className="road-glow" /> : null}
      <HeartParticles isComplete={isComplete} />
      {floatingMessages.map((message) => (
        <FloatingText key={message.id} message={message} />
      ))}
    </>
  );
}

function LaneControls({ lane, isComplete }: { lane: Lane; isComplete: boolean }) {
  return (
    <div className="lane-indicator" aria-hidden="true">
      {[0, 1, 2].map((laneIndex) => (
        <span
          className={[
            "lane-dot",
            lane === laneIndex ? "lane-dot--active" : "",
            isComplete ? "lane-dot--complete" : "",
          ].join(" ")}
          key={laneIndex}
        />
      ))}
    </div>
  );
}

function FloatingText({ message }: { message: FloatingMessage }) {
  return <div className={`floating-text floating-text--${message.kind}`}>{message.text}</div>;
}

function HeartParticles({ isComplete }: { isComplete: boolean }) {
  const particleCount = isComplete ? 16 : 8;

  return (
    <div className={`heart-particles ${isComplete ? "heart-particles--complete" : ""}`} aria-hidden="true">
      {Array.from({ length: particleCount }, (_, index) => (
        <span className="heart-particle" style={particleStyle(index, isComplete)} key={index} />
      ))}
    </div>
  );
}

function particleStyle(index: number, isComplete: boolean): CSSProperties {
  const activePositions = [
    [19, 64],
    [75, 58],
    [29, 47],
    [69, 44],
    [18, 74],
    [83, 70],
    [40, 55],
    [60, 63],
  ];
  const completePositions = [
    [21, 49],
    [78, 51],
    [28, 63],
    [73, 66],
    [34, 44],
    [66, 43],
    [18, 72],
    [82, 73],
    [43, 69],
    [56, 68],
    [25, 38],
    [76, 39],
    [31, 78],
    [69, 79],
    [45, 36],
    [56, 35],
  ];
  const positions = isComplete ? completePositions : activePositions;
  const [left, top] = positions[index % positions.length];
  const delay = (index % 8) * 0.28;
  const size = 10 + (index % 4) * 2;

  return {
    "--particle-left": `${left}%`,
    "--particle-top": `${top}%`,
    "--particle-delay": `${delay}s`,
    "--particle-size": `${size}px`,
  } as CSSProperties;
}

function RestartMiniButton({ onRestart }: { onRestart: () => void }) {
  return (
    <button
      className="restart-mini"
      aria-label="Restart Pedal Together"
      onClick={onRestart}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      type="button"
    >
      R
    </button>
  );
}
