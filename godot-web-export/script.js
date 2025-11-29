class SnowballTossGame {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.scoreElement = document.getElementById('score');
        this.levelElement = document.getElementById('level');
        this.powerUpTimerElement = document.getElementById('power-up-timer');
        this.timerElement = document.getElementById('timer');
        this.statusElement = document.getElementById('status');
        
        // Game constants
        this.CANVAS_WIDTH = 800;
        this.CANVAS_HEIGHT = 600;
        this.PLAYER_SIZE = 40;
        this.SNOWMAN_SIZE = 30;
        this.BOSS_SIZE = 60;
        this.SNOWBALL_SIZE = 15;
        this.GRAVITY = 0.3;
        this.THROW_SPEED = 8;
        this.SNOWMAN_SPEED_BASE = 2;
        
        // Game state
        this.gameStarted = false;
        this.gameOver = false;
        this.gameWon = false;
        this.score = 0;
        this.level = 1;
        this.misses = 0;
        this.maxMisses = 10;
        this.bossSpawnLevel = 5; // Every 5 levels
        this.lastBossLevel = 0;
        
        // Player
        this.playerSkin = 0; // 0: kid, 1: ninja, 2: robot, 3: snow-elf, 4: penguin
        this.playerX = this.CANVAS_WIDTH / 2 - this.PLAYER_SIZE / 2;
        this.playerY = this.CANVAS_HEIGHT - this.PLAYER_SIZE - 20;
        
        // Game objects
        this.snowmen = [];
        this.snowballs = [];
        this.powerUps = [];
        this.particles = [];
        this.boss = null;
        this.bossHealthBar = null;
        
        // Power-up state
        this.activePowerUp = null;
        this.powerUpEndTime = 0;
        this.shieldActive = false;
        
        // Timing
        this.lastSnowmanSpawn = 0;
        this.spawnInterval = 2000; // 2 seconds
        this.lastPowerUpSpawn = 0;
        this.powerUpSpawnInterval = 10000; // 10 seconds
        
        // Backgrounds
        this.backgrounds = ['#e0f2fe', '#b3e5fc', '#81d4fa', '#4fc3f7', '#29b6f6']; // Different blues for every 5 levels
        
        this.init();
    }
    
    init() {
        this.setupEventListeners();
        this.createSnowParticles();
        this.showStartScreen();
    }
    
    setupEventListeners() {
        // Mouse/touch events
        this.canvas.addEventListener('mousedown', (e) => this.handleThrow(e));
        this.canvas.addEventListener('touchstart', (e) => {
            e.preventDefault();
            this.handleThrow(e.touches[0]);
        });
        
        // Menu buttons
        document.getElementById('skins-button').addEventListener('click', () => this.showSkinsMenu());
        document.getElementById('restart-button').addEventListener('click', () => location.reload());
        document.getElementById('close-skins').addEventListener('click', () => this.hideSkinsMenu());
        
        // Skin selection
        document.querySelectorAll('.skin-option').forEach(option => {
            option.addEventListener('click', () => {
                const skin = parseInt(option.dataset.skin);
                if (this.canUnlockSkin(skin)) {
                    this.playerSkin = skin;
                    this.updateSkinSelection();
                    this.hideSkinsMenu();
                }
            });
        });
    }
    
    canUnlockSkin(skin) {
        const unlockScores = [0, 20, 50, 100, 200];
        return this.score >= unlockScores[skin];
    }
    
    updateSkinSelection() {
        document.querySelectorAll('.skin-option').forEach((option, index) => {
            if (index === this.playerSkin) {
                option.classList.add('selected');
            } else {
                option.classList.remove('selected');
            }
        });
    }
    
    handleThrow(event) {
        if (!this.gameStarted || this.gameOver || this.gameWon) return;
        
        const rect = this.canvas.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        
        this.throwSnowball(x, y);
        this.playSound('throw');
    }
    
    throwSnowball(targetX, targetY) {
        // Auto-aim to nearest snowman if available
        let aimX = targetX;
        let aimY = targetY;
        
        if (this.snowmen.length > 0 || this.boss) {
            const targets = this.boss ? [this.boss] : this.snowmen.filter(s => s.active);
            if (targets.length > 0) {
                let nearest = targets[0];
                let minDist = this.getDistance(this.playerX + this.PLAYER_SIZE/2, this.playerY, nearest.x + nearest.size/2, nearest.y + nearest.size/2);
                
                for (let target of targets) {
                    const dist = this.getDistance(this.playerX + this.PLAYER_SIZE/2, this.playerY, target.x + target.size/2, target.y + target.size/2);
                    if (dist < minDist) {
                        minDist = dist;
                        nearest = target;
                    }
                }
                
                aimX = nearest.x + nearest.size/2;
                aimY = nearest.y + nearest.size/2;
            }
        }
        
        // Calculate trajectory
        const startX = this.playerX + this.PLAYER_SIZE / 2;
        const startY = this.playerY;
        
        const dx = aimX - startX;
        const dy = aimY - startY;
        const distance = Math.sqrt(dx * dx + dy * dy);
        
        // Adjust throw power based on distance
        const power = Math.min(distance / 100, 1) * this.THROW_SPEED;
        
        const angle = Math.atan2(dy, dx);
        const velocityX = Math.cos(angle) * power;
        const velocityY = Math.sin(angle) * power - 2; // Slight upward bias
        
        // Handle power-ups
        if (this.activePowerUp === 'double') {
            // Throw two snowballs
            this.createSnowball(startX, startY, velocityX, velocityY);
            this.createSnowball(startX, startY, velocityX + 2, velocityY); // Slight offset
        } else {
            this.createSnowball(startX, startY, velocityX, velocityY);
        }
        
        // Reset mega power-up after use
        if (this.activePowerUp === 'fire') {
            this.activePowerUp = null;
            this.powerUpEndTime = 0;
            this.updatePowerUpDisplay();
        }
    }
    
    createSnowball(x, y, velocityX, velocityY) {
        const snowball = {
            x: x - this.SNOWBALL_SIZE / 2,
            y: y - this.SNOWBALL_SIZE / 2,
            velocityX: velocityX,
            velocityY: velocityY,
            size: this.activePowerUp === 'fire' ? this.SNOWBALL_SIZE * 1.5 : this.SNOWBALL_SIZE,
            fire: this.activePowerUp === 'fire',
            trail: []
        };
        
        this.snowballs.push(snowball);
    }
    
    getDistance(x1, y1, x2, y2) {
        return Math.sqrt((x2 - x1) ** 2 + (y2 - y1) ** 2);
    }
    
    update() {
        if (!this.gameStarted || this.gameOver || this.gameWon) return;
        
        const currentTime = Date.now();
        
        // Update power-ups
        if (this.activePowerUp && currentTime > this.powerUpEndTime) {
            this.activePowerUp = null;
            this.shieldActive = false;
            this.updatePowerUpDisplay();
        }
        
        // Update power-up timer display
        if (this.activePowerUp) {
            const remaining = Math.ceil((this.powerUpEndTime - currentTime) / 1000);
            this.timerElement.textContent = remaining;
        }
        
        // Spawn snowmen
        if (currentTime - this.lastSnowmanSpawn > this.spawnInterval) {
            this.spawnSnowman();
            this.lastSnowmanSpawn = currentTime;
        }
        
        // Spawn power-ups
        if (currentTime - this.lastPowerUpSpawn > this.powerUpSpawnInterval) {
            this.spawnPowerUp();
            this.lastPowerUpSpawn = currentTime;
        }
        
        // Spawn boss
        if (this.level % 5 === 0 && this.level !== this.lastBossLevel && !this.boss) {
            this.spawnBoss();
        }
        
        // Update snowballs
        this.snowballs = this.snowballs.filter(snowball => {
            snowball.velocityY += this.GRAVITY;
            snowball.x += snowball.velocityX;
            snowball.y += snowball.velocityY;
            
            // Add trail
            snowball.trail.push({ x: snowball.x, y: snowball.y });
            if (snowball.trail.length > 10) {
                snowball.trail.shift();
            }
            
            // Remove if off screen
            return snowball.y < this.CANVAS_HEIGHT + 50 && snowball.x > -50 && snowball.x < this.CANVAS_WIDTH + 50;
        });
        
        // Update snowmen
        const speedMultiplier = this.activePowerUp === 'slow' ? 0.5 : 1;
        this.snowmen.forEach(snowman => {
            if (!snowman.active) return;
            
            snowman.x -= snowman.speed * speedMultiplier;
            
            // Check if snowman reached left side (miss)
            if (snowman.x + snowman.size < 0) {
                snowman.active = false;
                if (!this.shieldActive) {
                    this.misses++;
                    if (this.misses >= this.maxMisses) {
                        this.gameOver = true;
                        this.showGameOverScreen();
                    }
                }
            }
        });
        
        // Update boss
        if (this.boss && this.boss.active) {
            this.boss.x += this.boss.direction * this.boss.speed * speedMultiplier;
            if (this.boss.x <= 0 || this.boss.x + this.boss.size >= this.CANVAS_WIDTH) {
                this.boss.direction *= -1;
            }
        }
        
        // Update power-ups
        this.powerUps.forEach(powerUp => {
            if (!powerUp.active) return;
            powerUp.y += 1; // Fall down
            
            // Remove if off screen
            if (powerUp.y > this.CANVAS_HEIGHT) {
                powerUp.active = false;
            }
        });
        
        // Check collisions
        this.checkCollisions();
        
        // Update level
        this.updateLevel();
        
        // Update particles
        this.updateParticles();
    }
    
    spawnSnowman() {
        const height = Math.random() * (this.CANVAS_HEIGHT - 200) + 100;
        const speed = this.SNOWMAN_SPEED_BASE + (this.level - 1) * 0.1; // Slight increase per level
        
        const snowman = {
            x: this.CANVAS_WIDTH,
            y: height,
            size: this.SNOWMAN_SIZE,
            speed: speed,
            active: true,
            hit: false
        };
        
        this.snowmen.push(snowman);
    }
    
    spawnBoss() {
        this.boss = {
            x: this.CANVAS_WIDTH / 2 - this.BOSS_SIZE / 2,
            y: 100,
            size: this.BOSS_SIZE,
            speed: 1,
            direction: 1,
            active: true,
            health: 5,
            maxHealth: 5
        };
        
        this.createBossHealthBar();
        this.playSound('boss_music');
    }
    
    spawnPowerUp() {
        const types = ['double', 'slow', 'fire', 'shield'];
        const type = types[Math.floor(Math.random() * types.length)];
        const x = Math.random() * (this.CANVAS_WIDTH - 40) + 20;
        
        const powerUp = {
            x: x,
            y: -40,
            size: 30,
            type: type,
            active: true
        };
        
        this.powerUps.push(powerUp);
    }
    
    checkCollisions() {
        // Snowballs vs Snowmen
        this.snowballs.forEach(snowball => {
            this.snowmen.forEach(snowman => {
                if (!snowman.active || snowman.hit) return;
                
                if (this.checkRectCollision(snowball, snowman)) {
                    snowman.hit = true;
                    snowman.active = false;
                    
                    // Score
                    let points = 1;
                    if (snowball.fire) points = 5; // Fire snowball instant kill
                    this.score += points;
                    this.scoreElement.textContent = this.score;
                    
                    // Effects
                    this.createHitEffect(snowman.x + snowman.size/2, snowman.y + snowman.size/2);
                    this.playSound('hit');
                    
                    // Remove snowball
                    snowball.y = this.CANVAS_HEIGHT + 100;
                }
            });
            
            // Snowballs vs Boss
            if (this.boss && this.boss.active) {
                if (this.checkRectCollision(snowball, this.boss)) {
                    this.boss.health -= snowball.fire ? 5 : 1; // Fire deals max damage
                    this.updateBossHealthBar();
                    
                    if (this.boss.health <= 0) {
                        this.boss.active = false;
                        this.score += 10;
                        this.scoreElement.textContent = this.score;
                        this.lastBossLevel = this.level;
                        this.createBossExplosion();
                        this.showLevelClear();
                        this.playSound('level_clear');
                        this.removeBossHealthBar();
                    } else {
                        this.playSound('boss_hit');
                    }
                    
                    // Effects
                    this.createHitEffect(this.boss.x + this.boss.size/2, this.boss.y + this.boss.size/2);
                    
                    // Remove snowball
                    snowball.y = this.CANVAS_HEIGHT + 100;
                }
            }
        });
        
        // Snowballs vs Power-ups
        this.snowballs.forEach(snowball => {
            this.powerUps.forEach(powerUp => {
                if (!powerUp.active) return;
                
                if (this.checkRectCollision(snowball, powerUp)) {
                    this.activatePowerUp(powerUp.type);
                    powerUp.active = false;
                    this.playSound('powerup');
                    
                    // Remove snowball
                    snowball.y = this.CANVAS_HEIGHT + 100;
                }
            });
        });
    }
    
    checkRectCollision(obj1, obj2) {
        return obj1.x < obj2.x + obj2.size &&
               obj1.x + obj1.size > obj2.x &&
               obj1.y < obj2.y + obj2.size &&
               obj1.y + obj1.size > obj2.y;
    }
    
    activatePowerUp(type) {
        this.activePowerUp = type;
        this.powerUpEndTime = Date.now() + 5000; // 5 seconds
        this.updatePowerUpDisplay();
        
        if (type === 'shield') {
            this.shieldActive = true;
        }
    }
    
    updatePowerUpDisplay() {
        if (this.activePowerUp) {
            this.powerUpTimerElement.style.display = 'block';
        } else {
            this.powerUpTimerElement.style.display = 'none';
        }
    }
    
    updateLevel() {
        const newLevel = Math.min(20, Math.floor(this.score / 10) + 1); // Level up every 10 points, max 20
        if (newLevel !== this.level) {
            this.level = newLevel;
            this.levelElement.textContent = this.level;
            this.adjustDifficulty();
            this.playSound('level_up');
        }
    }
    
    adjustDifficulty() {
        this.spawnInterval = Math.max(500, 2000 - (this.level - 1) * 100); // Faster spawning
        // Background change every 5 levels
        const bgIndex = Math.floor((this.level - 1) / 5);
        document.body.style.background = `linear-gradient(135deg, ${this.backgrounds[bgIndex]} 0%, #ffffff 100%)`;
    }
    
    createBossHealthBar() {
        this.bossHealthBar = document.createElement('div');
        this.bossHealthBar.className = 'boss-health-bar';
        this.bossHealthBar.innerHTML = '<div class="boss-health-fill"></div>';
        document.body.appendChild(this.bossHealthBar);
    }
    
    updateBossHealthBar() {
        if (this.bossHealthBar) {
            const fill = this.bossHealthBar.querySelector('.boss-health-fill');
            const percentage = (this.boss.health / this.boss.maxHealth) * 100;
            fill.style.width = `${percentage}%`;
        }
    }
    
    removeBossHealthBar() {
        if (this.bossHealthBar) {
            document.body.removeChild(this.bossHealthBar);
            this.bossHealthBar = null;
        }
    }
    
    createHitEffect(x, y) {
        for (let i = 0; i < 5; i++) {
            this.particles.push({
                x: x,
                y: y,
                velocityX: (Math.random() - 0.5) * 4,
                velocityY: (Math.random() - 0.5) * 4,
                life: 30,
                maxLife: 30,
                color: '#ffffff'
            });
        }
    }
    
    createBossExplosion() {
        for (let i = 0; i < 20; i++) {
            this.particles.push({
                x: this.boss.x + this.boss.size / 2,
                y: this.boss.y + this.boss.size / 2,
                velocityX: (Math.random() - 0.5) * 8,
                velocityY: (Math.random() - 0.5) * 8,
                life: 60,
                maxLife: 60,
                color: '#ffd700'
            });
        }
    }
    
    updateParticles() {
        this.particles = this.particles.filter(particle => {
            particle.x += particle.velocityX;
            particle.y += particle.velocityY;
            particle.velocityY += 0.1; // Gravity
            particle.life--;
            return particle.life > 0;
        });
    }
    
    createSnowParticles() {
        setInterval(() => {
            if (!this.gameStarted || this.gameOver || this.gameWon) return;
            
            const particle = document.createElement('div');
            particle.className = 'snow-particle';
            particle.style.left = Math.random() * 100 + 'vw';
            particle.style.width = Math.random() * 4 + 2 + 'px';
            particle.style.height = particle.style.width;
            particle.style.animationDuration = Math.random() * 3 + 2 + 's';
            
            document.body.appendChild(particle);
            
            setTimeout(() => {
                if (particle.parentNode) {
                    particle.parentNode.removeChild(particle);
                }
            }, 5000);
        }, 200);
    }
    
    render() {
        // Clear canvas
        this.ctx.fillStyle = this.getBackgroundColor();
        this.ctx.fillRect(0, 0, this.CANVAS_WIDTH, this.CANVAS_HEIGHT);
        
        if (!this.gameStarted) return;
        
        // Draw snowmen
        this.snowmen.forEach(snowman => {
            if (!snowman.active) return;
            
            this.drawSnowman(snowman.x, snowman.y, snowman.size, snowman.hit);
        });
        
        // Draw boss
        if (this.boss && this.boss.active) {
            this.drawBoss(this.boss.x, this.boss.y, this.boss.size);
        }
        
        // Draw power-ups
        this.powerUps.forEach(powerUp => {
            if (!powerUp.active) return;
            
            this.drawPowerUp(powerUp.x, powerUp.y, powerUp.size, powerUp.type);
        });
        
        // Draw snowballs
        this.snowballs.forEach(snowball => {
            this.drawSnowball(snowball.x, snowball.y, snowball.size, snowball.trail, snowball.fire);
        });
        
        // Draw particles
        this.particles.forEach(particle => {
            this.ctx.globalAlpha = particle.life / particle.maxLife;
            this.ctx.fillStyle = particle.color;
            this.ctx.beginPath();
            this.ctx.arc(particle.x, particle.y, 2, 0, Math.PI * 2);
            this.ctx.fill();
            this.ctx.globalAlpha = 1;
        });
        
        // Draw player
        this.drawPlayer();
        
        // Draw UI
        this.drawUI();
    }
    
    getBackgroundColor() {
        return '#f7fafc'; // Canvas background
    }
    
    drawSnowman(x, y, size, hit) {
        this.ctx.save();
        this.ctx.translate(x + size/2, y + size/2);
        
        if (hit) {
            this.ctx.globalAlpha = 0.5;
        }
        
        // Body
        this.ctx.fillStyle = '#ffffff';
        this.ctx.beginPath();
        this.ctx.arc(0, 0, size/2, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Eyes
        this.ctx.fillStyle = '#000000';
        this.ctx.beginPath();
        this.ctx.arc(-size/6, -size/4, size/12, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.beginPath();
        this.ctx.arc(size/6, -size/4, size/12, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Nose
        this.ctx.fillStyle = '#ff6b35';
        this.ctx.beginPath();
        this.ctx.arc(0, -size/8, size/10, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Buttons
        this.ctx.fillStyle = '#000000';
        this.ctx.beginPath();
        this.ctx.arc(0, -size/8, size/20, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.beginPath();
        this.ctx.arc(0, size/8, size/20, 0, Math.PI * 2);
        this.ctx.fill();
        
        this.ctx.restore();
    }
    
    drawBoss(x, y, size) {
        this.ctx.save();
        this.ctx.translate(x + size/2, y + size/2);
        
        // Body (larger)
        this.ctx.fillStyle = '#ffffff';
        this.ctx.beginPath();
        this.ctx.arc(0, 0, size/2, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Eyes (angry)
        this.ctx.fillStyle = '#ff0000';
        this.ctx.beginPath();
        this.ctx.arc(-size/4, -size/3, size/8, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.beginPath();
        this.ctx.arc(size/4, -size/3, size/8, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Nose (larger)
        this.ctx.fillStyle = '#ff6b35';
        this.ctx.beginPath();
        this.ctx.arc(0, -size/6, size/8, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Crown
        this.ctx.fillStyle = '#ffd700';
        this.ctx.fillRect(-size/3, -size/2 - 10, size/1.5, 15);
        
        this.ctx.restore();
    }
    
    drawPowerUp(x, y, size, type) {
        this.ctx.save();
        this.ctx.translate(x + size/2, y + size/2);
        
        let color;
        switch (type) {
            case 'double': color = '#ffd700'; break;
            case 'slow': color = '#4299e1'; break;
            case 'fire': color = '#e53e3e'; break;
            case 'shield': color = '#38a169'; break;
        }
        
        this.ctx.fillStyle = color;
        this.ctx.beginPath();
        this.ctx.arc(0, 0, size/2, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Glow effect
        this.ctx.shadowColor = color;
        this.ctx.shadowBlur = 10;
        this.ctx.beginPath();
        this.ctx.arc(0, 0, size/2, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.shadowBlur = 0;
        
        this.ctx.restore();
    }
    
    drawSnowball(x, y, size, trail, fire) {
        // Draw trail
        trail.forEach((point, index) => {
            this.ctx.globalAlpha = (index /trail.length) * 0.5;
            this.ctx.fillStyle = fire ? '#ff6b35' : '#e2e8f0';
            this.ctx.beginPath();
            this.ctx.arc(point.x + size/2, point.y + size/2, size/2 * (index / trail.length), 0, Math.PI * 2);
            this.ctx.fill();
        });
        this.ctx.globalAlpha = 1;
        
        // Draw snowball
        this.ctx.fillStyle = fire ? '#ff4500' : '#ffffff';
        this.ctx.beginPath();
        this.ctx.arc(x + size/2, y + size/2, size/2, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Shadow
        this.ctx.fillStyle = 'rgba(0,0,0,0.2)';
        this.ctx.beginPath();
        this.ctx.arc(x + size/2, y + size/2 + size/2, size/2, 0, Math.PI * 2);
        this.ctx.fill();
        
        this.ctx.restore();
    }
    
    drawPlayer() {
        this.ctx.save();
        this.ctx.translate(this.playerX + this.PLAYER_SIZE/2, this.playerY + this.PLAYER_SIZE/2);
        
        // Player skin colors and shapes
        const skins = [
            { color: '#ff6b35', emoji: '👦' }, // Kid
            { color: '#000000', emoji: '🥷' }, // Ninja
            { color: '#4a5568', emoji: '🤖' }, // Robot
            { color: '#38a169', emoji: '🧝‍♀️' }, // Snow-Elf
            { color: '#2d3748', emoji: '🐧' }  // Penguin
        ];
        
        const skin = skins[this.playerSkin];
        this.ctx.fillStyle = skin.color;
        this.ctx.fillRect(-this.PLAYER_SIZE/2, -this.PLAYER_SIZE/2, this.PLAYER_SIZE, this.PLAYER_SIZE);
        
        // Simple face
        this.ctx.fillStyle = '#ffffff';
        this.ctx.fillRect(-this.PLAYER_SIZE/4, -this.PLAYER_SIZE/4, this.PLAYER_SIZE/2, this.PLAYER_SIZE/2);
        
        this.ctx.restore();
    }
    
    drawUI() {
        // Draw crosshair or aiming line
        if (this.mouseX && this.mouseY) {
            this.ctx.strokeStyle = 'rgba(255,255,255,0.5)';
            this.ctx.lineWidth = 2;
            this.ctx.beginPath();
            this.ctx.moveTo(this.playerX + this.PLAYER_SIZE/2, this.playerY);
            this.ctx.lineTo(this.mouseX, this.mouseY);
            this.ctx.stroke();
        }
        
        // Draw shield effect if active
        if (this.shieldActive) {
            this.ctx.strokeStyle = '#38a169';
            this.ctx.lineWidth = 3;
            this.ctx.beginPath();
            this.ctx.arc(this.playerX + this.PLAYER_SIZE/2, this.playerY + this.PLAYER_SIZE/2, this.PLAYER_SIZE, 0, Math.PI * 2);
            this.ctx.stroke();
        }
    }
    
    showStartScreen() {
        const startScreen = document.createElement('div');
        startScreen.className = 'start-screen';
        startScreen.innerHTML = `
            <div class="start-content">
                <h1 class="start-title">Snowball Toss Adventure</h1>
                <p class="start-description">
                    Tap anywhere to throw snowballs at snowmen! Hit them for points and unlock new skins!
                </p>
                <button class="start-button">Start Game</button>
            </div>
        `;
        document.body.appendChild(startScreen);
        
        startScreen.querySelector('.start-button').addEventListener('click', () => {
            document.body.removeChild(startScreen);
            this.startGame();
        });
    }
    
    startGame() {
        this.gameStarted = true;
        this.statusElement.textContent = 'Game started! Good luck!';
        this.statusElement.className = 'status-message status-success';
        this.gameLoop();
    }
    
    showSkinsMenu() {
        document.getElementById('skins-menu').style.display = 'flex';
        this.updateSkinUnlocks();
    }
    
    hideSkinsMenu() {
        document.getElementById('skins-menu').style.display = 'none';
    }
    
    updateSkinUnlocks() {
        document.querySelectorAll('.skin-option').forEach((option, index) => {
            const unlockScores = [0, 20, 50, 100, 200];
            const canUnlock = this.score >= unlockScores[index];
            option.style.opacity = canUnlock ? '1' : '0.5';
            option.querySelector('.skin-unlock').textContent = canUnlock ? 'Unlocked' : `Unlock at ${unlockScores[index]} pts`;
        });
    }
    
    showLevelClear() {
        const levelClear = document.getElementById('level-clear');
        levelClear.style.display = 'flex';
        
        setTimeout(() => {
            levelClear.style.display = 'none';
            // Continue to next level
            this.level++;
            this.levelElement.textContent = this.level;
            this.adjustDifficulty();
        }, 3000);
    }
    
    showGameOverScreen() {
        const gameOverScreen = document.createElement('div');
        gameOverScreen.className = 'game-over-screen';
        gameOverScreen.innerHTML = `
            <div class="game-over-content">
                <h1 class="game-over-title">Game Over</h1>
                <p class="final-score">Final Score: ${this.score}</p>
                <button class="restart-button">Restart Game</button>
            </div>
        `;
        document.body.appendChild(gameOverScreen);
        
        gameOverScreen.querySelector('.restart-button').addEventListener('click', () => {
            location.reload();
        });
    }
    
    playSound(type) {
        // Placeholder for sound effects
        console.log(`Playing sound: ${type}`);
        // In a real implementation, you would play audio files here
        // Example: new Audio('sounds/' + type + '.wav').play();
    }
    
    gameLoop() {
        this.update();
        this.render();
        requestAnimationFrame(() => this.gameLoop());
    }
}

// Initialize game
const game = new SnowballTossGame();