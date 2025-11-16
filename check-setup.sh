#!/bin/bash

# Remote Mobile Agent POC - Setup Verification Script
# This script checks if all prerequisites are met

echo "================================"
echo "Remote Mobile Agent POC Setup Check"
echo "================================"
echo ""

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

check_command() {
    if command -v $1 &> /dev/null; then
        echo -e "${GREEN}✓${NC} $1 is installed"
        if [ ! -z "$2" ]; then
            version=$($1 $2 2>&1 | head -n1)
            echo "  Version: $version"
        fi
        return 0
    else
        echo -e "${RED}✗${NC} $1 is NOT installed"
        return 1
    fi
}

# Check Node.js
echo "Checking Node.js..."
if check_command "node" "--version"; then
    NODE_VERSION=$(node --version | cut -d'v' -f2 | cut -d'.' -f1)
    if [ "$NODE_VERSION" -lt 16 ]; then
        echo -e "${YELLOW}  Warning: Node.js v16+ recommended${NC}"
    fi
else
    echo "  Install from: https://nodejs.org/"
fi
echo ""

# Check npm
echo "Checking npm..."
check_command "npm" "--version"
echo ""

# Check MongoDB
echo "Checking MongoDB..."
if check_command "mongod" "--version"; then
    # Check if MongoDB is running
    if pgrep -x "mongod" > /dev/null; then
        echo -e "${GREEN}  MongoDB is running${NC}"
    else
        echo -e "${YELLOW}  MongoDB is installed but not running${NC}"
        echo "  Start with: mongod"
    fi
elif check_command "docker" "--version"; then
    echo -e "${YELLOW}  MongoDB not found, but Docker is available${NC}"
    echo "  Run: docker run -d -p 27017:27017 --name mongo mongo"
else
    echo "  Install from: https://www.mongodb.com/try/download/community"
    echo "  Or use Docker: docker run -d -p 27017:27017 mongo"
fi
echo ""

# Check Copilot CLI
echo "Checking GitHub Copilot CLI..."
if check_command "copilot" "--version"; then
    echo -e "${GREEN}  Copilot CLI is ready${NC}"
else
    echo "  Install with: npm install -g @githubnext/github-copilot-cli"
    echo "  Then authenticate: copilot"
fi
echo ""

# Check if in poc directory
if [ -f "package.json" ]; then
    echo -e "${GREEN}✓${NC} Found package.json"
    
    # Check if node_modules exists
    if [ -d "node_modules" ]; then
        echo -e "${GREEN}✓${NC} Dependencies are installed"
    else
        echo -e "${YELLOW}⚠${NC} Dependencies not installed"
        echo "  Run: npm install"
    fi
    
    # Check .env file
    if [ -f ".env" ]; then
        echo -e "${GREEN}✓${NC} .env file exists"
    else
        echo -e "${YELLOW}⚠${NC} .env file not found"
        echo "  Run: cp .env.example .env"
    fi
else
    echo -e "${YELLOW}⚠${NC} Not in poc directory?"
    echo "  Run this script from the poc directory"
fi
echo ""

# Summary
echo "================================"
echo "Summary"
echo "================================"
echo ""

ALL_GOOD=true

if ! command -v node &> /dev/null; then
    ALL_GOOD=false
    echo -e "${RED}✗ Node.js is required${NC}"
fi

if ! command -v npm &> /dev/null; then
    ALL_GOOD=false
    echo -e "${RED}✗ npm is required${NC}"
fi

if ! command -v mongod &> /dev/null && ! pgrep -x "mongod" > /dev/null; then
    echo -e "${YELLOW}⚠ MongoDB needs to be installed and running${NC}"
fi

if ! command -v copilot &> /dev/null; then
    echo -e "${YELLOW}⚠ Copilot CLI recommended for AI features${NC}"
fi

if [ "$ALL_GOOD" = true ]; then
    echo -e "${GREEN}All core requirements met!${NC}"
    echo ""
    echo "Next steps:"
    echo "  1. Ensure MongoDB is running"
    echo "  2. Run: npm install (if not done)"
    echo "  3. Run: npm start"
    echo "  4. Open: http://localhost:3000"
else
    echo -e "${RED}Please install missing requirements${NC}"
fi

echo ""
