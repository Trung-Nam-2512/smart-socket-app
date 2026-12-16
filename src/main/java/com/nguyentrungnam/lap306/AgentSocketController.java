package com.nguyentrungnam.lap306;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/agent/socket")
public class AgentSocketController {

    @Autowired
    private AgentSocketService agentSocketService;

    @GetMapping
    public Map<String, Object> status() {
        return agentSocketService.read();
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> setState(@RequestBody Map<String, Object> body) {
        Object raw = body == null ? null : body.get("state");
        String state = raw == null ? "" : String.valueOf(raw).trim().toLowerCase();
        if (!"on".equals(state) && !"off".equals(state)) {
            return ResponseEntity.badRequest().body(Map.of(
                    "ok", false,
                    "error", "state_must_be_on_or_off"));
        }
        Map<String, Object> result = agentSocketService.command(state);
        if (Boolean.FALSE.equals(result.get("ok"))) {
            int status = "command_device_missing".equals(result.get("error")) ? 404 : 502;
            return ResponseEntity.status(status).body(result);
        }
        return ResponseEntity.ok(result);
    }
}
