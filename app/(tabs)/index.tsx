import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  Dimensions,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// --- GAME CONSTANTS ---
const SHIP_WIDTH = 60;
const SHIP_HEIGHT = 78;
const SHIP_BOTTOM_OFFSET = 140;

const MIN_ASTEROID_SIZE = 24;
const MAX_ASTEROID_SIZE = 45;
const STAR_SIZE = 24;
const POWERUP_SIZE = 26;

const BASE_FALL_SPEED = 4;
const MAX_FALL_SPEED = 10;
const TICK_MS = 16; // ~60fps loop
const MOVE_STEP = 35;

const INVULNERABLE_DURATION = 1500;
const POWERUP_DURATION = 8000;

// --- TYPES ---
type Asteroid = {
  id: number;
  x: number;
  y: number;
  size: number;
  speed: number;
};

type CollectibleStar = {
  id: number;
  x: number;
  y: number;
  pulseAnim: Animated.Value;
};

type PowerUp = {
  id: number;
  x: number;
  y: number;
  type: 'shield' | 'magnet' | 'double' | 'slow' | 'life';
};

type Particle = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
};

export default function HomeScreen() {
  // --- STATE ---
  const [gameState, setGameState] = useState<'START' | 'COUNTDOWN' | 'PLAYING' | 'PAUSED' | 'GAMEOVER' | 'WIN'>('START');
  const [countdown, setCountdown] = useState<string | number>(3);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [combo, setCombo] = useState(1);

  // Statistics
  const [highScore, setHighScore] = useState(0);
  const [bestSurvivalTime, setBestSurvivalTime] = useState(0);
  const [gamesPlayed, setGamesPlayed] = useState(0);
  const [starsCollectedCount, setStarsCollectedCount] = useState(0);
  const [asteroidsDodged, setAsteroidsDodged] = useState(0);
  const [powerupsCollectedCount, setPowerupsCollectedCount] = useState(0);

  // Game Elements Lists (Trigger minimal re-renders by storing actual loops in refs)
  const [renderTrigger, setRenderTrigger] = useState(0);

  // Active Powerup Timers for UI
  const [activeShield, setActiveShield] = useState(false);
  const [activeMagnet, setActiveMagnet] = useState(false);
  const [activeDouble, setActiveDouble] = useState(false);
  const [activeSlow, setActiveSlow] = useState(false);

  // --- REFS FOR THE HIGH-SPEED LOOP ---
  const stateRef = useRef(gameState);
  const shipXRef = useRef(SCREEN_WIDTH / 2 - SHIP_WIDTH / 2);
  const scoreRef = useRef(0);
  const comboRef = useRef(1);
  const livesRef = useRef(3);
  
  const asteroidsRef = useRef<Asteroid[]>([]);
  const starsRef = useRef<CollectibleStar[]>([]);
  const powerupsRef = useRef<PowerUp[]>([]);
  const particlesRef = useRef<Particle[]>([]);

  const isInvulnerableRef = useRef(false);
  const invulnerableTimeRef = useRef(0);
  const flashAnimRef = useRef(new Animated.Value(1));
  
  // Powerup active references
  const shieldRef = useRef(false);
  const magnetRef = useRef(false);
  const doubleRef = useRef(false);
  const slowRef = useRef(false);
  const shieldTimeRef = useRef(0);
  const magnetTimeRef = useRef(0);
  const doubleTimeRef = useRef(0);
  const slowTimeRef = useRef(0);

  // Timers and Spawners
  const survivalTimeRef = useRef(0);
  const difficultyScaleRef = useRef(1);
  const lastAsteroidSpawnRef = useRef(0);
  const lastStarSpawnRef = useRef(0);
  const lastPowerupSpawnRef = useRef(0);
  const nextAsteroidIdRef = useRef(0);
  const nextStarIdRef = useRef(0);
  const nextPowerupIdRef = useRef(0);
  const nextParticleIdRef = useRef(0);

  // Stats Counters
  const sessionStarsRef = useRef(0);
  const sessionDodgedRef = useRef(0);
  const sessionPowerupsRef = useRef(0);

  // UI Animations
  const shipPulseAnim = useRef(new Animated.Value(1)).current;
  const bgStarsAnim = useRef(new Animated.Value(0)).current;
  const screenShakeAnim = useRef(new Animated.Value(0)).current;

  // Sync state helpers to avoid closures stale data
  useEffect(() => { stateRef.current = gameState; }, [gameState]);
  useEffect(() => { scoreRef.current = score; }, [score]);
  useEffect(() => { comboRef.current = combo; }, [combo]);
  useEffect(() => { livesRef.current = lives; }, [lives]);

  // --- SOUND HOOKS PLACEHOLDERS ---
  const playSound = (type: 'laser' | 'explosion' | 'star' | 'powerup' | 'gameover' | 'click' | 'countdown') => {
    // TODO: Expo-av implementation placeholder
    // console.log(`Playing sound: ${type}`);
  };

  // --- PERSISTENCE ---
  useEffect(() => {
    loadStats();
    // Background star loop animation
    Animated.loop(
      Animated.timing(bgStarsAnim, {
        toValue: 1,
        duration: 4000,
        useNativeDriver: true,
      })
    ).start();

    // Menu Ship pulsing animation
    Animated.loop(
      Animated.sequence([
        Animated.timing(shipPulseAnim, { toValue: 1.08, duration: 1000, useNativeDriver: true }),
        Animated.timing(shipPulseAnim, { toValue: 1.0, duration: 1000, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  const loadStats = async () => {
    try {
      const hScore = await AsyncStorage.getItem('space_high_score');
      const bTime = await AsyncStorage.getItem('space_best_time');
      const gPlayed = await AsyncStorage.getItem('space_games_played');
      const tStars = await AsyncStorage.getItem('space_total_stars');
      const tDodged = await AsyncStorage.getItem('space_total_dodged');
      const tPower = await AsyncStorage.getItem('space_total_powerups');

      if (hScore) setHighScore(parseInt(hScore));
      if (bTime) setBestSurvivalTime(parseFloat(bTime));
      if (gPlayed) setGamesPlayed(parseInt(gPlayed));
      if (tStars) setStarsCollectedCount(parseInt(tStars));
      if (tDodged) setAsteroidsDodged(parseInt(tDodged));
      if (tPower) setPowerupsCollectedCount(parseInt(tPower));
    } catch (e) {
      // Fail silently
    }
  };

  const saveStats = async (finalScore: number, finalTime: number) => {
    try {
      const newGamesPlayed = gamesPlayed + 1;
      setGamesPlayed(newGamesPlayed);
      await AsyncStorage.setItem('space_games_played', newGamesPlayed.toString());

      if (finalScore > highScore) {
        setHighScore(finalScore);
        await AsyncStorage.setItem('space_high_score', finalScore.toString());
      }
      if (finalTime > bestSurvivalTime) {
        setBestSurvivalTime(parseFloat(finalTime.toFixed(1)));
        await AsyncStorage.setItem('space_best_time', finalTime.toFixed(1));
      }

      const totalStars = starsCollectedCount + sessionStarsRef.current;
      setStarsCollectedCount(totalStars);
      await AsyncStorage.setItem('space_total_stars', totalStars.toString());

      const totalDodged = asteroidsDodged + sessionDodgedRef.current;
      setAsteroidsDodged(totalDodged);
      await AsyncStorage.setItem('space_total_dodged', totalDodged.toString());

      const totalPower = powerupsCollectedCount + sessionPowerupsRef.current;
      setPowerupsCollectedCount(totalPower);
      await AsyncStorage.setItem('space_total_powerups', totalPower.toString());
    } catch (e) {
      // Fail silently
    }
  };

  // --- PARTICLES ENGINE ---
  const spawnExplosion = (x: number, y: number, color: string = '#FF6B6B', count: number = 12) => {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * 5 + 2;
      particlesRef.current.push({
        id: nextParticleIdRef.current++,
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1,
        maxLife: Math.random() * 20 + 15,
        color,
        size: Math.random() * 4 + 3,
      });
    }
  };

  // --- SCREEN SHAKE ---
  const triggerScreenShake = () => {
    Animated.sequence([
      Animated.timing(screenShakeAnim, { toValue: 10, duration: 50, useNativeDriver: true }),
      Animated.timing(screenShakeAnim, { toValue: -10, duration: 50, useNativeDriver: true }),
      Animated.timing(screenShakeAnim, { toValue: 6, duration: 50, useNativeDriver: true }),
      Animated.timing(screenShakeAnim, { toValue: -6, duration: 50, useNativeDriver: true }),
      Animated.timing(screenShakeAnim, { toValue: 0, duration: 50, useNativeDriver: true }),
    ]).start();
  };

  // --- INITIALIZE & START CONTROLS ---
  const handleStartGame = () => {
    playSound('click');
    shipXRef.current = SCREEN_WIDTH / 2 - SHIP_WIDTH / 2;
    setScore(0);
    setLives(3);
    setCombo(1);
    
    asteroidsRef.current = [];
    starsRef.current = [];
    powerupsRef.current = [];
    particlesRef.current = [];
    
    survivalTimeRef.current = 0;
    difficultyScaleRef.current = 1;
    sessionStarsRef.current = 0;
    sessionDodgedRef.current = 0;
    sessionPowerupsRef.current = 0;

    shieldRef.current = false;
    magnetRef.current = false;
    doubleRef.current = false;
    slowRef.current = false;
    setActiveShield(false);
    setActiveMagnet(false);
    setActiveDouble(false);
    setActiveSlow(false);
    isInvulnerableRef.current = false;

    setGameState('COUNTDOWN');
    setCountdown(3);
  };

  // Countdown Loop
  useEffect(() => {
    if (gameState !== 'COUNTDOWN') return;

    playSound('countdown');
    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev === 3) return 2;
        if (prev === 2) return 1;
        if (prev === 1) return 'GO!';
        clearInterval(timer);
        setGameState('PLAYING');
        return 3;
      });
    }, 8000 / 8); // Scaled chunk

    return () => clearInterval(timer);
  }, [gameState]);

  // --- MOVEMENT HANDLERS ---
  const moveLeft = () => {
    if (gameState !== 'PLAYING') return;
    shipXRef.current = Math.max(shipXRef.current - MOVE_STEP, 0);
    setRenderTrigger(Math.random());
  };

  const moveRight = () => {
    if (gameState !== 'PLAYING') return;
    shipXRef.current = Math.min(shipXRef.current + MOVE_STEP, SCREEN_WIDTH - SHIP_WIDTH);
    setRenderTrigger(Math.random());
  };

  // --- MAIN CORE MECHANICS LOOP ---
  useEffect(() => {
    if (gameState !== 'PLAYING') return;

    const gameLoop = setInterval(() => {
      const now = Date.now();

      // 1. Advance Game Timers & Scale Difficulty
      survivalTimeRef.current += TICK_MS / 1000;
      difficultyScaleRef.current = 1 + survivalTimeRef.current / 25; // Scale every 25 seconds smoothly

      // 2. Handle Invulnerability Flash Counter
      if (isInvulnerableRef.current) {
        invulnerableTimeRef.current -= TICK_MS;
        if (invulnerableTimeRef.current <= 0) {
          isInvulnerableRef.current = false;
          flashAnimRef.current.setValue(1);
        } else {
          // Rapid toggling flash effect simulation
          flashAnimRef.current.setValue(Math.floor(now / 100) % 2 === 0 ? 0.3 : 1);
        }
      }

      // Update Powerup Expiration Buffers
      if (shieldRef.current) {
        shieldTimeRef.current -= TICK_MS;
        if (shieldTimeRef.current <= 0) { shieldRef.current = false; setActiveShield(false); }
      }
      if (magnetRef.current) {
        magnetTimeRef.current -= TICK_MS;
        if (magnetTimeRef.current <= 0) { magnetRef.current = false; setActiveMagnet(false); }
      }
      if (doubleRef.current) {
        doubleTimeRef.current -= TICK_MS;
        if (doubleTimeRef.current <= 0) { doubleRef.current = false; setActiveDouble(false); }
      }
      if (slowRef.current) {
        slowTimeRef.current -= TICK_MS;
        if (slowTimeRef.current <= 0) { slowRef.current = false; setActiveSlow(false); }
      }

      // 3. Spawners Engine
      const currentFallSpeed = Math.min(BASE_FALL_SPEED * (slowRef.current ? 0.5 : difficultyScaleRef.current), MAX_FALL_SPEED);
      const spawnInterval = Math.max(1200 - difficultyScaleRef.current * 100, 400);

      // Asteroids Spawning
      if (now - lastAsteroidSpawnRef.current > spawnInterval) {
        const size = Math.floor(Math.random() * (MAX_ASTEROID_SIZE - MIN_ASTEROID_SIZE)) + MIN_ASTEROID_SIZE;
        asteroidsRef.current.push({
          id: nextAsteroidIdRef.current++,
          x: Math.random() * (SCREEN_WIDTH - size),
          y: -size,
          size,
          speed: currentFallSpeed * (Math.random() * 0.4 + 0.8),
        });
        lastAsteroidSpawnRef.current = now;
      }

      // Collectible Stars Spawning
      if (now - lastStarSpawnRef.current > 3000) {
        starsRef.current.push({
          id: nextStarIdRef.current++,
          x: Math.random() * (SCREEN_WIDTH - STAR_SIZE),
          y: -STAR_SIZE,
          pulseAnim: new Animated.Value(1),
        });
        lastStarSpawnRef.current = now;
      }

      // PowerUps Spawning (Every 14s)
      if (now - lastPowerupSpawnRef.current > 14000) {
        const types: PowerUp['type'][] = ['shield', 'magnet', 'double', 'slow', 'life'];
        const chosenType = types[Math.floor(Math.random() * types.length)];
        powerupsRef.current.push({
          id: nextPowerupIdRef.current++,
          x: Math.random() * (SCREEN_WIDTH - POWERUP_SIZE),
          y: -POWERUP_SIZE,
          type: chosenType,
        });
        lastPowerupSpawnRef.current = now;
      }

      // 4. Update Particles Position
      particlesRef.current = particlesRef.current
        .map((p) => ({ ...p, x: p.x + p.vx, y: p.y + p.vy, life: p.life + 1 }))
        .filter((p) => p.life < p.maxLife);

      // 5. Build Ship Collision Hitbox Matrix (AABB)
      const shipLeft = shipXRef.current + 8;
      const shipRight = shipXRef.current + SHIP_WIDTH - 8;
      const shipTop = SCREEN_HEIGHT - SHIP_BOTTOM_OFFSET - SHIP_HEIGHT + 6;
      const shipBottom = SCREEN_HEIGHT - SHIP_BOTTOM_OFFSET;

      // 6. Handle Asteroids Updates & Collisions
      asteroidsRef.current = asteroidsRef.current.filter((ast) => {
        ast.y += ast.speed;

        // Verify bounds deletion
        if (ast.y > SCREEN_HEIGHT) {
          sessionDodgedRef.current += 1;
          setAsteroidsDodged((d) => d + 1);
          return false;
        }

        // AABB Intersect test
        const isColliding =
          shipLeft < ast.x + ast.size &&
          shipRight > ast.x &&
          shipTop < ast.y + ast.size &&
          shipBottom > ast.y;

        if (isColliding) {
          if (!isInvulnerableRef.current) {
            if (shieldRef.current) {
              // Shield break mechanics
              shieldRef.current = false;
              setActiveShield(false);
              spawnExplosion(ast.x + ast.size / 2, ast.y + ast.size / 2, '#00E5FF', 20);
              playSound('explosion');
              // Grant mini immunity window on shield crack
              isInvulnerableRef.current = true;
              invulnerableTimeRef.current = 600;
            } else {
              // Direct Health Damage
              const nextLives = livesRef.current - 1;
              setLives(nextLives);
              triggerScreenShake();
              spawnExplosion(ast.x + ast.size / 2, ast.y + ast.size / 2, '#FF6B6B', 25);
              playSound('explosion');

              if (nextLives <= 0) {
                playSound('gameover');
                setGameState('GAMEOVER');
                saveStats(scoreRef.current, survivalTimeRef.current);
              } else {
                isInvulnerableRef.current = true;
                invulnerableTimeRef.current = INVULNERABLE_DURATION;
              }
            }
          }
          return false; // Wipe asteroid out on hit
        }
        return true;
      });

      // 7. Handle Star Interactions
      starsRef.current = starsRef.current.filter((star) => {
        // Magnet mechanics pulled vectors
        if (magnetRef.current) {
          const dx = (shipXRef.current + SHIP_WIDTH / 2) - (star.x + STAR_SIZE / 2);
          const dy = (SCREEN_HEIGHT - SHIP_BOTTOM_OFFSET - SHIP_HEIGHT / 2) - (star.y + STAR_SIZE / 2);
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 220) {
            star.x += (dx / dist) * 7;
            star.y += (dy / dist) * 7;
          } else {
            star.y += currentFallSpeed;
          }
        } else {
          star.y += currentFallSpeed;
        }

        if (star.y > SCREEN_HEIGHT) return false;

        const isColliding =
          shipLeft < star.x + STAR_SIZE &&
          shipRight > star.x &&
          shipTop < star.y + STAR_SIZE &&
          shipBottom > star.y;

        if (isColliding) {
          playSound('star');
          const pointsEarned = 5 * comboRef.current * (doubleRef.current ? 2 : 1);
          setScore((s) => {
            const newScore = s + pointsEarned;
            if (newScore >= 100) {
              setGameState('WIN');
              saveStats(newScore, survivalTimeRef.current);
            }
            return newScore;
          });
          sessionStarsRef.current += 1;
          spawnExplosion(star.x + STAR_SIZE / 2, star.y + STAR_SIZE / 2, '#FFD700', 10);
          return false;
        }
        return true;
      });

      // 8. Handle Powerups Processing
      powerupsRef.current = powerupsRef.current.filter((pup) => {
        pup.y += currentFallSpeed;
        if (pup.y > SCREEN_HEIGHT) return false;

        const isColliding =
          shipLeft < pup.x + POWERUP_SIZE &&
          shipRight > pup.x &&
          shipTop < pup.y + POWERUP_SIZE &&
          shipBottom > pup.y;

        if (isColliding) {
          playSound('powerup');
          sessionPowerupsRef.current += 1;
          spawnExplosion(pup.x + POWERUP_SIZE / 2, pup.y + POWERUP_SIZE / 2, '#7C5CFC', 15);

          switch (pup.type) {
            case 'shield':
              shieldRef.current = true;
              shieldTimeRef.current = POWERUP_DURATION;
              setActiveShield(true);
              break;
            case 'magnet':
              magnetRef.current = true;
              magnetTimeRef.current = POWERUP_DURATION;
              setActiveMagnet(true);
              break;
            case 'double':
              doubleRef.current = true;
              doubleTimeRef.current = POWERUP_DURATION;
              setActiveDouble(true);
              break;
            case 'slow':
              slowRef.current = true;
              slowTimeRef.current = POWERUP_DURATION;
              setActiveSlow(true);
              break;
            case 'life':
              setLives((l) => Math.min(l + 1, 5));
              break;
          }
          return false;
        }
        return true;
      });

      // Passive Tick Score updates dynamically based on survival step
      if (Math.floor(now / 1000) % 2 === 0 && now % TICK_MS === 0) {
        setScore((s) => {
          const nextS = s + 1;
          if (nextS >= 100) {
            setGameState('WIN');
            saveStats(nextS, survivalTimeRef.current);
          }
          return nextS;
        });
      }

      // Request visual update frame render pass trigger state mutation
      setRenderTrigger(now);
    }, TICK_MS);

    return () => clearInterval(gameLoop);
  }, [gameState]);

  // --- TOGGLE PAUSE HANDLERS ---
  const handleTogglePause = () => {
    playSound('click');
    if (gameState === 'PLAYING') setGameState('PAUSED');
    else if (gameState === 'PAUSED') setGameState('PLAYING');
  };

  const handleReturnToHome = () => {
    playSound('click');
    setGameState('START');
  };

  // --- MOTION STYLING PREP ---
  const translateYBg = bgStarsAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, SCREEN_HEIGHT],
  });

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" />

      {/* BACKGROUND COSMIC LAYER */}
      <Animated.View style={[styles.starfieldContainer, { transform: [{ translateY: translateYBg }] }]}>
        <View style={[styles.starPixel, { top: 40, left: 60 }]} />
        <View style={[styles.starPixel, { top: 150, left: 280 }]} />
        <View style={[styles.starPixel, { top: 320, left: 110 }]} />
        <View style={[styles.starPixel, { top: 480, left: 230 }]} />
        <View style={[styles.starPixel, { top: 620, left: 45 }]} />
        <View style={[styles.starPixel, { top: 740, left: 310 }]} />
      </Animated.View>
      <Animated.View style={[styles.starfieldContainer, { transform: [{ translateY: bgStarsAnim.interpolate({ inputRange: [0, 1], outputRange: [-SCREEN_HEIGHT, 0] }) }] }]}>
        <View style={[styles.starPixel, { top: 80, left: 190 }]} />
        <View style={[styles.starPixel, { top: 220, left: 40 }]} />
        <View style={[styles.starPixel, { top: 400, left: 290 }]} />
        <View style={[styles.starPixel, { top: 560, left: 150 }]} />
        <View style={[styles.starPixel, { top: 700, left: 80 }]} />
      </Animated.View>

      {/* ==================== SCREEN STATE: START MENU ==================== */}
      {gameState === 'START' && (
        <View style={styles.menuContainer}>
          <View style={styles.header}>
            <Text style={styles.title}>SPACE ESCAPE</Text>
            <Text style={styles.subtitle}>RUNNER</Text>
          </View>

          <Animated.View style={[styles.menuShipWrapper, { transform: [{ scale: shipPulseAnim }] }]}>
            <View style={styles.shipNose} />
            <View style={styles.shipBody} />
            <View style={styles.shipFinsRow}>
              <View style={styles.shipFinLeft} />
              <View style={styles.shipFinRight} />
            </View>
          </Animated.View>

          <View style={styles.dashboardStats}>
            <Text style={styles.dashboardStatsTitle}>PILOT PROFILE RECORDS</Text>
            <View style={styles.statsRowGrid}>
              <View style={styles.statsCell}><Text style={styles.cellLabel}>HIGH SCORE</Text><Text style={styles.cellVal}>{highScore}</Text></View>
              <View style={styles.statsCell}><Text style={styles.cellLabel}>BEST TIME</Text><Text style={styles.cellVal}>{bestSurvivalTime}s</Text></View>
            </View>
            <View style={styles.statsRowGrid}>
              <View style={styles.statsCell}><Text style={styles.cellLabel}>TOTAL RUNS</Text><Text style={styles.cellVal}>{gamesPlayed}</Text></View>
              <View style={styles.statsCell}><Text style={styles.cellLabel}>STARS</Text><Text style={styles.cellVal}>{starsCollectedCount}</Text></View>
            </View>
          </View>

          <TouchableOpacity style={styles.startButton} onPress={handleStartGame} activeOpacity={0.8}>
            <Text style={styles.startButtonText}>LAUNCH VEHICLE</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ==================== SCREEN STATE: PLAYING / HUD MATRIX ==================== */}
      {(gameState === 'PLAYING' || gameState === 'PAUSED' || gameState === 'COUNTDOWN') && (
        <Animated.View style={[styles.gameArena, { transform: [{ translateX: screenShakeAnim }, { translateY: screenShakeAnim }] }]}>
          
          {/* TOP HEADS UP DISPLAY PANEL */}
          <View style={styles.hudHeader}>
            <View style={styles.hudLeft}>
              <Text style={styles.scoreLabel}>SCORE</Text>
              <Text style={styles.scoreValue}>{score}</Text>
            </View>

            {/* Active Status Condition Icons Indicators */}
            <View style={styles.powerupIndicatorsRow}>
              {activeShield && <View style={[styles.miniIndicatorCircle, { backgroundColor: '#00E5FF' }]} />}
              {activeMagnet && <View style={[styles.miniIndicatorCircle, { backgroundColor: '#FFD700' }]} />}
              {activeSlow && <View style={[styles.miniIndicatorCircle, { backgroundColor: '#9B51E0' }]} />}
              {activeDouble && <View style={[styles.miniIndicatorCircle, { backgroundColor: '#FF8A00' }]} />}
            </View>

            <View style={styles.hudRight}>
              <View style={styles.livesHeartRow}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <View 
                    key={i} 
                    style={[
                      styles.heartNode, 
                      { backgroundColor: i < lives ? '#FF6B6B' : 'transparent', borderColor: '#FF6B6B' }
                    ]} 
                  />
                ))}
              </View>
              <TouchableOpacity style={styles.pauseTriggerButton} onPress={handleTogglePause}>
                <Text style={styles.pauseTriggerText}>||</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ASTEROIDS RENDER MATRICES */}
          {asteroidsRef.current.map((ast) => (
            <View
              key={ast.id}
              style={[
                styles.asteroid,
                { left: ast.x, top: ast.y, width: ast.size, height: ast.size, borderRadius: ast.size / 2 },
              ]}
            />
          ))}

          {/* COLLECTIBLE STARS MATRICES */}
          {starsRef.current.map((star) => (
            <View
              key={star.id}
              style={[styles.starCollectibleNode, { left: star.x, top: star.y }]}
            >
              <View style={styles.starCoreShape} />
            </View>
          ))}

          {/* POWERUPS OBJECT ELEMENTS */}
          {powerupsRef.current.map((pup) => (
            <View
              key={pup.id}
              style={[
                styles.powerupNodeBox,
                { left: pup.x, top: pup.y },
                pup.type === 'shield' && { borderColor: '#00E5FF' },
                pup.type === 'magnet' && { borderColor: '#FFD700' },
                pup.type === 'slow' && { borderColor: '#9B51E0' },
                pup.type === 'double' && { borderColor: '#FF8A00' },
                pup.type === 'life' && { borderColor: '#27AE60' },
              ]}
            >
              <Text style={styles.powerupLetterSymbol}>
                {pup.type === 'shield' && 'S'}
                {pup.type === 'magnet' && 'M'}
                {pup.type === 'slow' && 'W'}
                {pup.type === 'double' && 'X'}
                {pup.type === 'life' && '+'}
              </Text>
            </View>
          ))}

          {/* ENGINE PARTICLES LAYER */}
          {particlesRef.current.map((p) => (
            <View
              key={p.id}
              style={[
                styles.particlePoint,
                {
                  left: p.x,
                  top: p.y,
                  width: p.size,
                  height: p.size,
                  borderRadius: p.size / 2,
                  backgroundColor: p.color,
                  opacity: 1 - p.life / p.maxLife,
                },
              ]}
            />
          ))}

          {/* SPACESHIP NODE COMPONENT */}
          <Animated.View 
            style={[
              styles.spaceship, 
              { left: shipXRef.current, opacity: flashAnimRef.current },
            ]}
          >
            {shieldRef.current && <View style={styles.shieldAuraBubble} />}
            <View style={styles.shipNose} />
            <View style={styles.shipBody}>
              <View style={styles.shipWindow} />
            </View>
            <View style={styles.shipFinsRow}>
              <View style={styles.shipFinLeft} />
              <View style={styles.shipFinRight} />
            </View>
          </Animated.View>

          {/* CONTROLS HORIZONTAL TRAVERSAL ACTION BAR */}
          <View style={styles.controlsRow}>
            <TouchableOpacity style={styles.controlButton} onPress={moveLeft} activeOpacity={0.7}>
              <Text style={styles.controlButtonText}>◀ Move Left</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.controlButton} onPress={moveRight} activeOpacity={0.7}>
              <Text style={styles.controlButtonText}>Move Right ▶</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* ==================== SCREEN STATE: COUNTDOWN LAYER ==================== */}
      {gameState === 'COUNTDOWN' && (
        <View style={styles.gameOverOverlay}>
          <Text style={styles.countdownBigText}>{countdown}</Text>
        </View>
      )}

      {/* ==================== SCREEN STATE: PAUSE OVERLAY ==================== */}
      {gameState === 'PAUSED' && (
        <View style={styles.gameOverOverlay}>
          <Text style={styles.pausedTitle}>SYSTEM PAUSED</Text>
          <TouchableOpacity style={[styles.startButton, { marginBottom: 16 }]} onPress={handleTogglePause}>
            <Text style={styles.startButtonText}>RESUME FLIGHT</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[styles.startButton, { backgroundColor: '#151A2E', borderWidth: 1, borderColor: '#2A2F4A' }]} onPress={handleReturnToHome}>
            <Text style={[styles.startButtonText, { color: '#8890B5' }]}>ABORT MISSION</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ==================== SCREEN STATE: GAME OVER VIEW OVERLAY ==================== */}
      {gameState === 'GAMEOVER' && (
        <View style={styles.gameOverOverlay}>
          <Text style={styles.gameOverTitle}>GAME OVER</Text>
          <Text style={styles.gameOverScore}>Final Score: {score}</Text>

          <View style={styles.endStatsCard}>
            <Text style={styles.endSummaryHeader}>MISSION LOG SUMMARY</Text>
            <Text style={styles.endSummaryTxt}>Flight Duration: {survivalTimeRef.current.toFixed(1)}s</Text>
            <Text style={styles.endSummaryTxt}>Asteroids Evaded: {sessionDodgedRef.current}</Text>
            <Text style={styles.endSummaryTxt}>Energy Crystals: {sessionStarsRef.current}</Text>
            <Text style={styles.endSummaryTxt}>Modules Loaded: {sessionPowerupsRef.current}</Text>
          </View>

          <TouchableOpacity style={[styles.startButton, { marginBottom: 14 }]} onPress={handleStartGame} activeOpacity={0.8}>
            <Text style={styles.startButtonText}>PLAY AGAIN</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.startButton, { backgroundColor: '#151A2E' }]} onPress={handleReturnToHome} activeOpacity={0.8}>
            <Text style={[styles.startButtonText, { color: '#8890B5' }]}>MAIN MENU</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* ==================== SCREEN STATE: WINNING OVERLAY SCREEN ==================== */}
      {gameState === 'WIN' && (
        <View style={styles.gameOverOverlay}>
          <Text style={[styles.gameOverTitle, { color: '#00E5FF' }]}>VICTORY ACHEIVED</Text>
          <Text style={styles.gameOverScore}>Target Score 100 Reached!</Text>

          <View style={styles.endStatsCard}>
            <Text style={[styles.endSummaryHeader, { color: '#00E5FF' }]}>SUPREME RECORD LOG</Text>
            <Text style={styles.endSummaryTxt}>Time Elapsed: {survivalTimeRef.current.toFixed(1)}s</Text>
            <Text style={styles.endSummaryTxt}>Dodged Objects: {sessionDodgedRef.current}</Text>
            <Text style={styles.endSummaryTxt}>Total Score: {score}</Text>
          </View>

          <TouchableOpacity style={[styles.startButton, { marginBottom: 14 }]} onPress={handleStartGame} activeOpacity={0.8}>
            <Text style={styles.startButtonText}>NEXT LEVEL ATTEMPT</Text>
          </TouchableOpacity>

          <TouchableOpacity style={[styles.startButton, { backgroundColor: '#151A2E' }]} onPress={handleReturnToHome} activeOpacity={0.8}>
            <Text style={[styles.startButtonText, { color: '#8890B5' }]}>RETURN BASE</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

// --- STYLE ENGINE MATRIX ---
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0E1A',
  },
  starfieldContainer: {
    position: 'absolute',
    width: '100%',
    height: SCREEN_HEIGHT,
    top: 0,
    left: 0,
  },
  starPixel: {
    position: 'absolute',
    width: 3,
    height: 3,
    backgroundColor: '#ffffff',
    opacity: 0.6,
  },
  menuContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  gameArena: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  header: { alignItems: 'center', marginBottom: 30, marginTop: 20 },
  title: { fontSize: 36, fontWeight: '800', color: '#F5F7FF', letterSpacing: 2 },
  subtitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#7C5CFC',
    letterSpacing: 6,
    marginTop: 4,
  },
  menuShipWrapper: {
    width: SHIP_WIDTH,
    height: SHIP_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 40,
  },
  dashboardStats: {
    backgroundColor: '#151A2E',
    borderRadius: 16,
    padding: 20,
    width: '100%',
    borderWidth: 1,
    borderColor: '#2A2F4A',
    marginBottom: 35,
  },
  dashboardStatsTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#7C5CFC',
    textAlign: 'center',
    letterSpacing: 1.5,
    marginBottom: 14,
  },
  statsRowGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  statsCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
  },
  cellLabel: { fontSize: 10, fontWeight: '600', color: '#8890B5', letterSpacing: 1 },
  cellVal: { fontSize: 18, fontWeight: '800', color: '#00E5FF', marginTop: 2 },
  hudHeader: {
    position: 'absolute',
    top: 16,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    zIndex: 10,
  },
  hudLeft: { alignItems: 'flex-start' },
  hudRight: { alignItems: 'flex-end', flexDirection: 'row', alignItems: 'center' },
  scoreLabel: { fontSize: 11, fontWeight: '600', color: '#8890B5', letterSpacing: 1 },
  scoreValue: { fontSize: 28, fontWeight: '800', color: '#00E5FF' },
  livesHeartRow: { flexDirection: 'row', marginRight: 12 },
  heartNode: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    marginLeft: 4,
  },
  pauseTriggerButton: {
    backgroundColor: '#151A2E',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#2A2F4A',
  },
  pauseTriggerText: { color: '#F5F7FF', fontWeight: '700', fontSize: 12 },
  powerupIndicatorsRow: {
    flexDirection: 'row',
  },
  miniIndicatorCircle: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginHorizontal: 2,
  },
  startButton: {
    backgroundColor: '#7C5CFC',
    paddingVertical: 16,
    paddingHorizontal: 48,
    borderRadius: 12,
    width: '85%',
    alignItems: 'center',
    shadowColor: '#7C5CFC',
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  startButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700', letterSpacing: 1 },
  asteroid: {
    position: 'absolute',
    backgroundColor: '#FF6B6B',
    borderWidth: 2,
    borderColor: '#FFB3B3',
  },
  starCollectibleNode: {
    position: 'absolute',
    width: STAR_SIZE,
    height: STAR_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starCoreShape: {
    width: STAR_SIZE - 4,
    height: STAR_SIZE - 4,
    backgroundColor: '#FFD700',
    transform: [{ rotate: '45deg' }],
    borderRadius: 3,
  },
  powerupNodeBox: {
    position: 'absolute',
    width: POWERUP_SIZE,
    height: POWERUP_SIZE,
    borderRadius: 6,
    borderWidth: 2,
    backgroundColor: '#151A2E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  powerupLetterSymbol: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  particlePoint: {
    position: 'absolute',
  },
  spaceship: { 
    position: 'absolute', 
    bottom: SHIP_BOTTOM_OFFSET, 
    width: SHIP_WIDTH, 
    alignItems: 'center',
  },
  shieldAuraBubble: {
    position: 'absolute',
    width: SHIP_WIDTH + 24,
    height: SHIP_HEIGHT + 24,
    borderRadius: (SHIP_HEIGHT + 24) / 2,
    borderWidth: 2,
    borderColor: '#00E5FF',
    backgroundColor: 'rgba(0, 229, 255, 0.15)',
    top: -12,
  },
  shipNose: {
    width: 0,
    height: 0,
    borderLeftWidth: 12,
    borderRightWidth: 12,
    borderBottomWidth: 20,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#00E5FF',
  },
  shipBody: {
    width: 36,
    height: 40,
    backgroundColor: '#7C5CFC',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -2,
  },
  shipWindow: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#0B0E1A',
    borderWidth: 2,
    borderColor: '#F5F7FF',
  },
  shipFinsRow: { flexDirection: 'row', justifyContent: 'space-between', width: SHIP_WIDTH, marginTop: -6 },
  shipFinLeft: {
    width: 0,
    height: 0,
    borderTopWidth: 16,
    borderRightWidth: 14,
    borderTopColor: 'transparent',
    borderRightColor: '#5B3FD9',
  },
  shipFinRight: {
    width: 0,
    height: 0,
    borderTopWidth: 16,
    borderLeftWidth: 14,
    borderTopColor: 'transparent',
    borderLeftColor: '#5B3FD9',
  },
  controlsRow: {
    position: 'absolute',
    bottom: 40,
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    paddingHorizontal: 24,
  },
  controlButton: {
    backgroundColor: '#151A2E',
    borderWidth: 1,
    borderColor: '#2A2F4A',
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 10,
    width: '46%',
    alignItems: 'center',
  },
  controlButtonText: { color: '#F5F7FF', fontSize: 14, fontWeight: '600' },
  gameOverOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(11, 14, 26, 0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  countdownBigText: { fontSize: 72, fontWeight: '900', color: '#00E5FF', letterSpacing: 2 },
  pausedTitle: { fontSize: 32, fontWeight: '800', color: '#7C5CFC', marginBottom: 24, letterSpacing: 1 },
  gameOverTitle: { fontSize: 36, fontWeight: '800', color: '#FF6B6B', letterSpacing: 2, marginBottom: 12 },
  gameOverScore: { fontSize: 18, color: '#F5F7FF', marginBottom: 20, fontWeight: '600' },
  endStatsCard: {
    backgroundColor: '#151A2E',
    borderWidth: 1,
    borderColor: '#2A2F4A',
    borderRadius: 12,
    padding: 16,
    width: '85%',
    marginBottom: 24,
  },
  endSummaryHeader: { fontSize: 12, fontWeight: '700', color: '#FF6B6B', letterSpacing: 1, marginBottom: 10, textAlign: 'center' },
  endSummaryTxt: { color: '#8890B5', fontSize: 13, paddingVertical: 3, textAlign: 'left', paddingLeft: 10 },
});