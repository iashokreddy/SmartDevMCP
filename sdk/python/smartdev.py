"""
SmartDev MCP Python SDK v5.0
Enterprise AI Software Engineering Platform

Usage:
    from smartdev import SmartDevClient

    client = SmartDevClient(endpoint="http://localhost:3100")
    result = client.call_tool("memory_remember", {
        "key": "arch-decision-1",
        "content": "Using PostgreSQL for persistent storage",
        "category": "architecture"
    })
"""

import json
import urllib.request
import urllib.error
from typing import Any, Dict, List, Optional, Union

VERSION = "5.0.0"
SDK_NAME = "SmartDev MCP Python SDK"


class SmartDevError(Exception):
    """SmartDev API error."""
    def __init__(self, message: str, status_code: int = 0):
        super().__init__(message)
        self.status_code = status_code


class ToolResult:
    """Result from a SmartDev tool call."""
    def __init__(self, content: List[Dict], is_error: bool = False):
        self.content = content
        self.is_error = is_error

    @property
    def text(self) -> str:
        """Get the text content of the result."""
        for item in self.content:
            if item.get("type") == "text":
                return item.get("text", "")
        return ""

    def __repr__(self):
        return f"ToolResult(text={self.text[:100]!r}, is_error={self.is_error})"


class SmartDevClient:
    """
    SmartDev MCP Python Client.

    Provides a Python interface to the SmartDev MCP Enterprise Platform.

    Example:
        client = SmartDevClient(endpoint="http://localhost:3100")

        # Remember architecture decision
        client.remember("db-choice", "PostgreSQL 16 for all data", "architecture")

        # Recall
        print(client.recall("db-choice"))

        # Run doctor
        print(client.run_doctor())

        # Security scan
        print(client.security_scan())
    """

    def __init__(
        self,
        endpoint: str = "http://localhost:3100",
        timeout: int = 30,
        api_key: Optional[str] = None,
        workspace: Optional[str] = None,
    ):
        self.endpoint = endpoint.rstrip("/")
        self.timeout = timeout
        self.api_key = api_key
        self.workspace = workspace

    def _request(self, path: str, body: Optional[Dict] = None) -> Any:
        """Make an HTTP request to the SmartDev MCP server."""
        url = f"{self.endpoint}{path}"
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        data = json.dumps(body).encode("utf-8") if body else None
        req = urllib.request.Request(url, data=data, headers=headers, method="POST" if body else "GET")

        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            raise SmartDevError(f"HTTP {e.code}: {e.read().decode()}", e.code)
        except urllib.error.URLError as e:
            raise SmartDevError(f"Connection failed: {e.reason}", 0)

    def call_tool(self, tool_name: str, args: Dict[str, Any] = None) -> ToolResult:
        """Call any SmartDev MCP tool by name."""
        result = self._request("/tools/call", {"name": tool_name, "arguments": args or {}})
        return ToolResult(
            content=result.get("content", []),
            is_error=result.get("isError", False),
        )

    def list_tools(self) -> List[Dict]:
        """List all available tools."""
        return self._request("/tools")

    def health(self) -> Dict:
        """Check server health."""
        return self._request("/health")

    def server_info(self) -> Dict:
        """Get server information."""
        return self._request("/info")

    # ==================== Workspace ====================

    def register_project(self, path: str, name: Optional[str] = None) -> str:
        result = self.call_tool("workspace_register", {"path": path, "name": name})
        return result.text

    def switch_project(self, project_id: str) -> str:
        result = self.call_tool("workspace_switch", {"id": project_id})
        return result.text

    def list_projects(self) -> str:
        result = self.call_tool("workspace_list", {})
        return result.text

    # ==================== AI Memory ====================

    def remember(self, key: str, content: str, category: str, tags: List[str] = None) -> None:
        """Store information in AI persistent memory."""
        self.call_tool("memory_remember", {"key": key, "content": content, "category": category, "tags": tags or []})

    def recall(self, query: str, category: Optional[str] = None) -> str:
        """Recall information from AI memory."""
        result = self.call_tool("memory_recall", {"query": query, "category": category})
        return result.text

    def memory_summary(self) -> str:
        """Get a summary of all AI memory."""
        result = self.call_tool("memory_summary", {})
        return result.text

    # ==================== Filesystem ====================

    def read_file(self, path: str) -> str:
        result = self.call_tool("fs_read_file", {"path": path})
        return result.text

    def write_file(self, path: str, content: str) -> None:
        self.call_tool("fs_write_file", {"path": path, "content": content})

    def list_directory(self, path: str) -> str:
        result = self.call_tool("fs_list_directory", {"path": path})
        return result.text

    # ==================== Terminal ====================

    def execute(self, command: str, cwd: Optional[str] = None) -> str:
        result = self.call_tool("terminal_execute", {"command": command, "cwd": cwd})
        return result.text

    def npm(self, args: str, cwd: Optional[str] = None) -> str:
        result = self.call_tool("terminal_npm", {"args": args, "cwd": cwd})
        return result.text

    # ==================== Enterprise ====================

    def create_enterprise_project(
        self, project_id: str, name: str, path: str,
        description: str = "", tech_stack: List[str] = None
    ) -> str:
        result = self.call_tool("enterprise_project_create", {
            "id": project_id, "name": name, "path": path,
            "description": description, "techStack": tech_stack or []
        })
        return result.text

    def add_roadmap_item(
        self, title: str, description: str = "",
        priority: str = "medium", estimated_days: int = 5
    ) -> str:
        result = self.call_tool("enterprise_roadmap_add", {
            "title": title, "description": description,
            "priority": priority, "estimatedDays": estimated_days
        })
        return result.text

    def track_debt(self, title: str, severity: str = "medium", area: str = "general") -> str:
        result = self.call_tool("enterprise_debt_add", {
            "title": title, "severity": severity, "area": area
        })
        return result.text

    def create_adr(self, title: str, context: str, decision: str, consequences: str, author: str) -> str:
        result = self.call_tool("enterprise_adr_create", {
            "title": title, "context": context, "decision": decision,
            "consequences": consequences, "author": author
        })
        return result.text

    def business_dashboard(self) -> str:
        result = self.call_tool("enterprise_bi_business", {})
        return result.text

    def velocity_dashboard(self) -> str:
        result = self.call_tool("enterprise_bi_velocity", {})
        return result.text

    # ==================== Security ====================

    def security_scan(self) -> str:
        result = self.call_tool("security_dependency_scan", {})
        return result.text

    def secret_scan(self) -> str:
        result = self.call_tool("security_secret_scan", {})
        return result.text

    def owasp_check(self) -> str:
        result = self.call_tool("security_owasp_check", {})
        return result.text

    def compliance_report(self, standard: str = "all") -> str:
        result = self.call_tool("security_compliance_report", {"standard": standard})
        return result.text

    # ==================== Doctor ====================

    def run_doctor(self) -> str:
        result = self.call_tool("doctor_run_full", {})
        return result.text

    def check_typescript(self, package: Optional[str] = None) -> str:
        result = self.call_tool("doctor_typescript", {"package": package})
        return result.text

    # ==================== Agent ====================

    def create_plan(self, plan_type: str, params: Dict[str, str] = None) -> str:
        result = self.call_tool("agent_plan", {"type": plan_type, "params": params or {}})
        return result.text

    def quality_check(self, gate: Optional[str] = None) -> str:
        result = self.call_tool("agent_quality_check", {"gate": gate})
        return result.text

    # ==================== Cloud ====================

    def generate_iac(self, provider: str, components: List[str] = None) -> str:
        result = self.call_tool("cloud_generate_iac", {
            "provider": provider, "components": components or ["api", "database", "redis"]
        })
        return result.text

    def deployment_guide(self, provider: str) -> str:
        result = self.call_tool("cloud_deployment_guide", {"provider": provider})
        return result.text

    # ==================== Testing ====================

    def run_tests(self) -> str:
        result = self.call_tool("test_run_all", {})
        return result.text

    def test_quality_report(self) -> str:
        result = self.call_tool("test_quality_report", {})
        return result.text

    # ==================== Observability ====================

    def observability_stats(self) -> str:
        result = self.call_tool("observability_stats", {})
        return result.text

    def readiness_report(self) -> str:
        result = self.call_tool("enterprise_readiness_report", {})
        return result.text


# ==================== Convenience Functions ====================

_default_client: Optional[SmartDevClient] = None


def get_client(endpoint: str = "http://localhost:3100", **kwargs) -> SmartDevClient:
    """Get the default SmartDev client."""
    global _default_client
    if _default_client is None:
        import os
        _default_client = SmartDevClient(
            endpoint=os.environ.get("SMARTDEV_ENDPOINT", endpoint),
            api_key=os.environ.get("SMARTDEV_API_KEY"),
            **kwargs,
        )
    return _default_client


if __name__ == "__main__":
    # Quick test
    client = SmartDevClient()
    try:
        health = client.health()
        print(f"✅ SmartDev MCP: {health}")
    except SmartDevError as e:
        print(f"❌ Cannot connect to SmartDev MCP: {e}")
        print("   Start the server with: npm run dev (in merepath-dev-mcp)")
