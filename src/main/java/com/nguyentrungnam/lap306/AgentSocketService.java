package com.nguyentrungnam.lap306;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

@Service
public class AgentSocketService {

    static final String COMMAND_TOPIC = "home/s3/cmd";
    static final String STATUS_TOPIC = "home/s3/status";
    private static final ZoneId VIETNAM = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final String COMMAND_ON = "0";
    private static final String COMMAND_OFF = "1";

    @Autowired
    private DeviceRepository deviceRepository;
    @Autowired
    private PowerConsumptionHistoryRepository powerHistoryRepository;
    @Autowired
    private MqttPublisherService mqttPublisherService;

    @Value("${socket.agent.online-seconds:15}")
    private long onlineSeconds;

    public Map<String, Object> read() {
        return snapshot(null, null);
    }

    public Map<String, Object> command(String state) {
        String mqttPayload = commandPayload(state);
        Optional<Device> commandDevice = deviceRepository.findByTopic(COMMAND_TOPIC);
        if (commandDevice.isEmpty()) {
            Map<String, Object> missing = new LinkedHashMap<>();
            missing.put("ok", false);
            missing.put("error", "command_device_missing");
            return missing;
        }

        LocalDateTime sentAt = LocalDateTime.now(VIETNAM);
        try {
            mqttPublisherService.publish(COMMAND_TOPIC, mqttPayload);
        } catch (RuntimeException ex) {
            Map<String, Object> failed = new LinkedHashMap<>();
            failed.put("ok", false);
            failed.put("error", "publish_failed");
            return failed;
        }

        PowerConsumptionHistory confirmed = waitForState(state, sentAt);
        Map<String, Object> body = snapshot(state, confirmed != null);
        body.put("requested", state);
        return body;
    }

    static String commandPayload(String state) {
        if ("on".equals(state)) {
            return COMMAND_ON;
        }
        if ("off".equals(state)) {
            return COMMAND_OFF;
        }
        throw new IllegalArgumentException(state);
    }

    static String stateFromRelay(Integer relay) {
        if (relay == null) {
            return "unknown";
        }
        return relay == 0 ? "on" : "off";
    }

    private PowerConsumptionHistory waitForState(String state, LocalDateTime sentAt) {
        for (int attempt = 0; attempt < 8; attempt++) {
            PowerConsumptionHistory latest = latestStatus();
            if (latest != null
                    && state.equals(stateFromRelay(latest.getRelay()))
                    && latest.getTimestamp() != null
                    && !latest.getTimestamp().isBefore(sentAt.minusSeconds(1))) {
                return latest;
            }
            try {
                Thread.sleep(500);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                return null;
            }
        }
        return null;
    }

    private PowerConsumptionHistory latestStatus() {
        return deviceRepository.findByTopic(STATUS_TOPIC)
                .map(device -> powerHistoryRepository.findFirstByDeviceIdOrderByTimestampDesc(device.getId()))
                .orElse(null);
    }

    private Map<String, Object> snapshot(String requested, Boolean confirmed) {
        Map<String, Object> body = new LinkedHashMap<>();
        PowerConsumptionHistory latest = latestStatus();
        if (latest == null) {
            body.put("ok", true);
            body.put("state", "unknown");
            body.put("online", false);
            body.put("voltage", null);
            body.put("current", null);
            body.put("power", null);
            body.put("updatedAt", null);
            body.put("ageSeconds", null);
        } else {
            LocalDateTime now = LocalDateTime.now(VIETNAM);
            Long age = latest.getTimestamp() == null
                    ? null
                    : Duration.between(latest.getTimestamp(), now).getSeconds();
            boolean online = age != null && age >= -2 && age <= onlineSeconds;
            body.put("ok", true);
            body.put("state", stateFromRelay(latest.getRelay()));
            body.put("online", online);
            body.put("voltage", latest.getVoltage());
            body.put("current", latest.getCurrent());
            body.put("power", latest.getPower());
            body.put("updatedAt", latest.getTimestamp() == null ? null : latest.getTimestamp().toString());
            body.put("ageSeconds", age);
        }
        if (requested != null) {
            body.put("requested", requested);
            body.put("confirmed", Boolean.TRUE.equals(confirmed));
        }
        return body;
    }
}
