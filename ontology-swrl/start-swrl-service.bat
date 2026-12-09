@echo off
REM SWRL Service Startup Script
REM
REM This service runs on Java 25.
REM
REM To install Java 25:
REM   - Download from: https://adoptium.net/temurin/releases/?version=25
REM   - Or use: winget install EclipseAdoptium.Temurin.25.JDK
REM   - Or use Chocolatey: choco install temurin25

REM Auto-detect Java 25 installation
SET JAVA_25_HOME=
FOR /D %%G IN ("C:\Program Files\Eclipse Adoptium\jdk-25*") DO SET JAVA_25_HOME=%%G

IF NOT DEFINED JAVA_25_HOME (
    FOR /D %%G IN ("C:\Program Files\Java\jdk-25*") DO SET JAVA_25_HOME=%%G
)

IF NOT DEFINED JAVA_25_HOME (
    echo ERROR: Java 25 not found!
    echo.
    echo Please install Java 25:
    echo   winget install EclipseAdoptium.Temurin.25.JDK
    echo.
    pause
    exit /b 1
)

IF NOT EXIST "%JAVA_25_HOME%\bin\java.exe" (
    echo ERROR: Java 25 not found at %JAVA_25_HOME%
    pause
    exit /b 1
)

echo Starting SWRL Service with Java 25...
echo JAVA_25_HOME: %JAVA_25_HOME%

cd /d "%~dp0"

"%JAVA_25_HOME%\bin\java.exe" -jar target\ontology-swrl-1.0.0.jar

pause
