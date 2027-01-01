from fastapi import HTTPException
from .store import store


def apply_environment(project_id, environment_id, base_url, variables):
    values = {}
    if environment_id:
        environment = store.get("apiEnvironments", environment_id, project_id)
        if not environment:
            raise HTTPException(404, "环境不存在")
        base_url = environment["baseUrl"]
        values = dict(environment.get("variables", {}))
    return base_url, {**values, **variables}
