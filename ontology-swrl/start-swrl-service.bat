@echo off
REM SWRL Service Startup Script
REM
REM This service runs on Java 27.
REM
REM To install Java 27:
REM   - Download from: https://adoptium.net/temurin/releases/?version=27
REM   - Or use: winget install EclipseAdoptium.Temurin.27.JDK
REM   - Or use Chocolatey: choco install temurin27

REM Auto-detect Java 27 installation
SET JAVA_27_HOME=
FOR /D %%G IN ("C:\Program Files\Eclipse Adoptium\jdk-27*") DO SET JAVA_27_HOME=%%G

IF NOT DEFINED JAVA_27_HOME (
    FOR /D %%G IN ("C:\Program Files\Java\jdk-27*") DO SET JAVA_27_HOME=%%G
)

IF NOT DEFINED JAVA_27_HOME (
    echo ERROR: Java 27 not found!
    echo.
    echo Please install Java 27:
    echo   winget install EclipseAdoptium.Temurin.27.JDK
    echo.
    pause
    exit /b 1
)

IF NOT EXIST "%JAVA_27_HOME%\bin\java.exe" (
    echo ERROR: Java 27 not found at %JAVA_27_HOME%
    pause
    exit /b 1
)

echo Starting SWRL Service with Java 27...
echo JAVA_27_HOME: %JAVA_27_HOME%

cd /d "%~dp0"

"%JAVA_27_HOME%\bin\java.exe" -jar target\ontology-swrl-1.0.0.jar

pause
