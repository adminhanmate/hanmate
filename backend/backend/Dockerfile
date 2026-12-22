FROM maven:3.9-eclipse-temurin-25 AS build
WORKDIR /app
COPY . .
RUN mvn -B clean package -DskipTests

FROM eclipse-temurin:25-jre
WORKDIR /app
# Run as an unprivileged user. /data/course-files is created here so the
# named volume inherits hanmate ownership on first use; existing volumes
# created by root-run containers must be fixed (see doc/SECURITY-PRODUCTION.md).
RUN groupadd -r hanmate \
    && useradd -r -u 10001 -g hanmate hanmate \
    && mkdir -p /data/course-files \
    && chown -R hanmate:hanmate /app /data
COPY --from=build --chown=hanmate:hanmate /app/target/*.jar app.jar
USER hanmate
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-jar", "app.jar"]
