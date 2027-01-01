from pydantic import BaseModel, Field
from .schemas import ApiSuiteStep


class WorkspaceSave(BaseModel):
    name: str = Field(min_length=1)
    module: str = "未分组"
    apiId: str = ""
    baseUrl: str = ""
    request: ApiSuiteStep


class EnvironmentSave(BaseModel):
    name: str = Field(min_length=1)
    baseUrl: str = Field(min_length=1)
    variables: dict[str, str] = Field(default_factory=dict)


class WorkspaceSend(BaseModel):
    environmentId: str = ""
    baseUrl: str = ""
    variables: dict[str, str] = Field(default_factory=dict)
    request: ApiSuiteStep
