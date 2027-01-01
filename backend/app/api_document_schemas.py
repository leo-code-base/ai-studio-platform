from typing import Literal
from pydantic import BaseModel, Field


class DocumentField(BaseModel):
    name: str = Field(min_length=1)
    type: Literal["string", "integer", "number", "boolean", "object", "array"] = "string"
    required: bool = False
    description: str = ""


class DocumentParameter(DocumentField):
    location: Literal["path", "query", "header", "body"] = "query"


class DocumentResponse(BaseModel):
    status: str = Field(pattern=r"^(?:[1-5][0-9]{2}|default)$")
    description: str = Field(min_length=1)
    contentType: Literal["application/json", "text/plain", "text/html"] = "application/json"
    fields: list[DocumentField] = Field(default_factory=list)
    example: str = ""


class DocumentSave(BaseModel):
    description: str = ""
    authentication: Literal["unspecified", "none", "bearer", "cookie"] = "unspecified"
    cookieName: str = ""
    parameters: list[DocumentParameter] = Field(default_factory=list)
    responses: list[DocumentResponse] = Field(default_factory=list)
