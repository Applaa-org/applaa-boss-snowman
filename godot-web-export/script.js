class SnowballTossGame {
    constructor() {
        this.canvas = document.getElementById('gameCanvas');
        this.ctx = this.canvas.getContext('2d');
        this.scoreElement = document.getElementById('score');
        this.levelElement = document.getElementById('level');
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
        this.bossSpawnScore = 50;
        this.lastBossScore = 0;
        
        // Player
        this.playerSkin = 0; // 0: default, 1: blue, 2: santa, 3: elf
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
        
        // Timing
        this.lastSnowmanSpawn = 0;
        this.spawnInterval = 2000; // 2 seconds
        this.lastPowerUpSpawn = 0;
        this.powerUpSpawnChance = 0.05; // 5%
        
        // Controls
        this.mouseX = 0;
        this.mouseY = 0;
        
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
        
        // Mouse move for aiming
        this.canvas.addEventListener('mousemove', (e) => {
            const rect = this.canvas.getBoundingClientRect();
            this.mouseX = e.clientX - rect.left;
            this.mouseY = e.clientY - rect.top;
        });
        
        // Keyboard for desktop
        document.addEventListener('keydown', (e) => {
            if (e.code === 'Space') {
                e.preventDefault();
                this.handleThrow({ clientX: this.canvas.width / 2, clientY: this.canvas.height / 2 });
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
        
        const snowball = {
            x: startX - this.SNOWBALL_SIZE / 2,
            y: startY - this.SNOWBALL_SIZE / 2,
            velocityX: velocityX,
            velocityY: velocityY,
            size: this.activePowerUp === 'mega' ? this.SNOWBALL_SIZE * 2 : this.SNOWBALL_SIZE,
            mega: this.activePowerUp === 'mega',
            trail: []
        };
        
        this.snowballs.push(snowball);
        
        // Reset mega power-up after use
        if (this.activePowerUp === 'mega') {
            this.activePowerUp = null;
            this.powerUpEndTime = 0;
            this.updatePowerUpDisplay();
        }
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
            this.updatePowerUpDisplay();
        }
        
        // Spawn snowmen
        if (currentTime - this.lastSnowmanSpawn > this.spawnInterval) {
            this.spawnSnowman();
            this.lastSnowmanSpawn = currentTime;
        }
        
        // Spawn power-ups randomly
        if (Math.random() < this.powerUpSpawnChance && currentTime - this.lastPowerUpSpawn > 10000) {
            this.spawnPowerUp();
            this.lastPowerUpSpawn = currentTime;
        }
        
        // Spawn boss
        if (this.score >= this.bossSpawnScore && this.score - this.lastBossScore >= 50 && !this.boss) {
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
        this.snowmen.forEach(snowman => {
            if (!snowman.active) return;
            
            if (this.activePowerUp !== 'freeze') {
                snowman.x -= snowman.speed;
            }
            
            // Check if snowman reached left side (miss)
            if (snowman.x + snowman.size < 0) {
                snowman.active = false;
                this.misses++;
                if (this.misses >= this.maxMisses) {
                    this.gameOver = true;
                    this.showGameOverScreen();
                }
            }
        });
        
        // Update boss
        if (this.boss && this.boss.active) {
            if (this.activePowerUp !== 'freeze') {
                this.boss.x += this.boss.direction * this.boss.speed;
                if (this.boss.x <= 0 || this.boss.x + this.boss.size >= this.CANVAS_WIDTH) {
                    this.boss.direction *= -1;
                }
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
        const speed = this.SNOWMAN_SPEED_BASE + (this.level - 1) * 0.5;
        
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
        this.playSound('boss_appear');
    }
    
    spawnPowerUp() {
        const types = ['rapid', 'double', 'freeze', 'mega'];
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
                    let points = this.activePowerUp === 'double' ? 2 : 1;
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
                    this.boss.health -= snowball.mega ? 2 : 1;
                    this.updateBossHealthBar();
                    
                    if (this.boss.health <= 0) {
                        this.boss.active = false;
                        this.score += 10;
                        this.scoreElement.textContent = this.score;
                        this.lastBossScore = this.score;
                        this.createBossExplosion();
                        this.playSound('boss_defeat');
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
        this.powerUpEndTime = Date.now() + (type === 'freeze' ? 3000 : 5000);
        this.updatePowerUpDisplay();
    }
    
    updatePowerUpDisplay() {
        const display = document.getElementById('power-up-display');
        if (display) {
            if (this.activePowerUp) {
                display.textContent = `Power-up: ${this.activePowerUp.charAt(0).toUpperCase() + this.activePowerUp.slice(1)}`;
                display.className = `power-up-active power-up-${this.activePowerUp}`;
            } else {
                display.textContent = '';
                display.className = 'power-up-active';
            }
        }
    }
    
    updateLevel() {
        let newLevel = 1;
        if (this.score >= 100) newLevel = 5;
        else if (this.score >= 60) newLevel = 4;
        else if (this.score >= 40) newLevel = 3;
        else if (this.score >= 20) newLevel = 2;
        
        if (newLevel !== this.level) {
            this.level = newLevel;
            this.levelElement.textContent = `Level ${this.level}`;
            this.showLevelUpAnimation();
            this.adjustDifficulty();
            this.playSound('level_up');
        }
    }
    
    adjustDifficulty() {
        switch (this.level) {
            case 2:
                this.spawnInterval = 1800;
                break;
            case 3:
                this.spawnInterval = 1500;
                break;
            case 4:
                this.SNOWMAN_SPEED_BASE = 3;
                break;
            case 5:
                this.powerUpSpawnChance = 0.07;
                break;
        }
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
            this.drawSnowball(snowball.x, snowball.y, snowball.size, snowball.trail);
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
        const baseColor = [224, 242, 254]; // Light blue
        const tint = (this.level - 1) * 10;
        return `rgb(${Math.max(0, baseColor[0] - tint)}, ${Math.max(0, baseColor[1] - tint)}, ${baseColor[2]})`;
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
            case 'rapid': color = '#d69e2e'; break;
            case 'double': color = '#ffd700'; break;
            case 'freeze': color = '#4299e1'; break;
            case 'mega': color = '#e2e8f0'; break;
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
    
    drawSnowball(x, y, size, trail) {
        // Draw trail
        trail.forEach((point, index) => {
            this.ctx.globalAlpha = (index / trail.length) * 0.5;
            this.ctx.fillStyle = '#e2e8f0';
            this.ctx.beginPath();
            this.ctx.arc(point.x + size/2, point.y + size/2, size/2 * (index / trail.length), 0, Math.PI * 2);
            this.ctx.fill();
        });
        this.ctx.globalAlpha = 1;
        
        // Draw snowball
        this.ctx.fillStyle = '#ffffff';
        this.ctx.beginPath();
        this.ctx.arc(x + size/2, y + size/2, size/2, 0, Math.PI * 2);
        this.ctx.fill();
        
        // Shadow
        this.ctx.fillStyle = 'rgba(0,0        this.ctx.fillStyle = 'rgba(0,0,0,0.2)';
        this.ctx.beginPath();
        this.ctx.arc(x + size/2, y + size/2 + size/2, size/2, 0, Math.PI * 2);
        this.ctx.fill();
        
        this.ctx.restore();
    }
    
    drawPlayer() {
        this.ctx.save();
        this.ctx.translate(this.playerX + this.PLAYER_SIZE/2, this.playerY + this.PLAYER_SIZE/2);
        
        // Player skin colors
        const skins = [
            '#ff6b35', // Default red
            '#4299e1', // Blue
            '#d69e2e', // Santa (gold)
            '#38a169'  // Elf (green)
        ];
        
        this.ctx.fillStyle = skins[this.playerSkin];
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
    }
    
    showStartScreen() {
        const startScreen = document.createElement('div');
        startScreen.className = 'start-screen';
        startScreen.innerHTML = `
            <div class="start-content">
                <h1 class="start-title">Snowball Toss Adventure</h1>
                <p class="start-description">
                    Tap or click to throw snowballs at snowmen! Hit them for points, avoid missing too many, and defeat the boss!
                </p>
                <div class="skin-selector">
                    <h3>Choose Your Skin</h3>
                    <div class="skin-grid">
                        <div class="skin-option" data-skin="0">
                            <div class="skin-preview">👦</div>
                            <div class="skin-name">Default</div>
                        </div>
                        <div class="skin-option" data-skin="1">
                            <div class="skin-preview">🧊</div>
                            <div class="skin-name">Blue Kid</div>
                        </div>
                        <div class="skin-option" data-skin="2">
                            <div class="skin-preview">🎅</div>
                            <div class="skin-name">Santa</div>
                        </div>
                        <div class="skin-option" data-skin="3">
                            <div class="skin-preview">🧝</div>
                            <div class="skin-name">Elf</div>
                        </div>
                    </div>
                </div>
                <button class="start-button">Start Game</button>
            </div>
        `;
        document.body.appendChild(startScreen);
        
        // Skin selection
        startScreen.querySelectorAll('.skin-option').forEach(option => {
            option.addEventListener('click', () => {
                startScreen.querySelectorAll('.skin-option').forEach(opt => opt.classList.remove('selected'));
                option.classList.add('selected');
                this.playerSkin = parseInt(option.dataset.skin);
            });
        });
        
        // Start game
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
    
    showLevelUpAnimation() {
        const animation = document.createElement('div');
        animation.className = 'level-up-animation';
        animation.textContent = 'LEVEL UP!';
        document.body.appendChild(animation);
        
        setTimeout(() => {
            document.body.removeChild(animation);
        }, 2000);
    }
    
    playSound(type) {
        // Placeholder for sound effects
        console.log(`Playing sound: ${type}`);
        // In a real implementation, you would play audio files here
    }
    
    gameLoop() {
        this.update();
        this.render();
        requestAnimationFrame(() => this.gameLoop());
    }
}

// Initialize game
const game = new SnowballTossGame();