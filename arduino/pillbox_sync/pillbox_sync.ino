#include <Ultrasonic.h>
Ultrasonic ultrasonic(12, 13); // Trig 接 12, Echo 接 13

int distance;

void setup() {
  Serial.begin(9600);
}

void loop() {
  distance = ultrasonic.read(); // 讀取距離（單位：公分）
  Serial.write(distance);       // 傳送數值給 Processing
  delay(100);
}