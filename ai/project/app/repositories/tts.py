import json
from typing import Any

import mysql.connector

from app.core.database import get_mysql_connection


def create_tts_model(data: dict[str, Any]) -> dict[str, Any]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO ai_tts_models
                    (name, storage_key, source_uri, license, model_sha256,
                     voices_sha256, available_voice_ids, active)
                VALUES (%s, %s, %s, %s, %s, %s, %s, 1)
                """,
                (
                    data["name"],
                    data["storage_key"],
                    data["source_uri"],
                    data["license"],
                    data["model_sha256"],
                    data["voices_sha256"],
                    json.dumps(data["available_voice_ids"]),
                ),
            )
            model_id = cursor.lastrowid
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()

    model = get_tts_model(model_id)
    if model is None:
        raise RuntimeError("Created TTS model could not be loaded")
    return model


def list_tts_models() -> list[dict[str, Any]]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT m.id, m.name, m.source_uri, m.license, m.active,
                       m.available_voice_ids, m.created_at,
                       COUNT(v.id) AS voice_count
                FROM ai_tts_models m
                LEFT JOIN ai_tts_voices v ON v.model_id = m.id
                GROUP BY m.id
                ORDER BY m.created_at DESC, m.id DESC
                """
            )
            models = cursor.fetchall()
            for model in models:
                model["available_voice_ids"] = _decode_voice_ids(
                    model["available_voice_ids"]
                )
            return models
        finally:
            cursor.close()
    finally:
        connection.close()


def get_tts_model(model_id: int) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT id, name, storage_key, source_uri, license,
                       model_sha256, voices_sha256, available_voice_ids,
                       active, created_at
                FROM ai_tts_models
                WHERE id = %s
                """,
                (model_id,),
            )
            model = cursor.fetchone()
            if model is not None:
                model["available_voice_ids"] = _decode_voice_ids(
                    model["available_voice_ids"]
                )
            return model
        finally:
            cursor.close()
    finally:
        connection.close()


def delete_tts_model(model_id: int) -> str | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT storage_key
                FROM ai_tts_models
                WHERE id = %s
                FOR UPDATE
                """,
                (model_id,),
            )
            model = cursor.fetchone()
            if model is None:
                connection.rollback()
                return None
            cursor.execute(
                "DELETE FROM ai_tts_models WHERE id = %s",
                (model_id,),
            )
            connection.commit()
            return model["storage_key"]
        except mysql.connector.Error:
            connection.rollback()
            raise
        finally:
            cursor.close()
    finally:
        connection.close()


def create_tts_voice(data: dict[str, Any]) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                INSERT INTO ai_tts_voices
                    (model_id, voice_id, display_name, gender, language, active)
                SELECT id, %s, %s, %s, %s, %s
                FROM ai_tts_models
                WHERE id = %s AND active = 1
                """,
                (
                    data["voice_id"],
                    data["display_name"],
                    data["gender"],
                    data["language"],
                    data["active"],
                    data["model_id"],
                ),
            )
            if cursor.rowcount == 0:
                connection.rollback()
                return None
            voice_id = cursor.lastrowid
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    return get_tts_voice(voice_id)


def list_tts_voices(active_only: bool = False) -> list[dict[str, Any]]:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            query = """
                SELECT v.id, v.model_id, m.name AS model_name, v.voice_id,
                       v.display_name, v.gender, v.language, v.active,
                       v.created_at
                FROM ai_tts_voices v
                JOIN ai_tts_models m ON m.id = v.model_id
                WHERE m.active = 1
            """
            if active_only:
                query += " AND v.active = 1"
            query += " ORDER BY v.gender, v.display_name, v.id"
            cursor.execute(query)
            return cursor.fetchall()
        finally:
            cursor.close()
    finally:
        connection.close()


def get_tts_voice(voice_record_id: int) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor(dictionary=True)
        try:
            cursor.execute(
                """
                SELECT v.id, v.model_id, m.name AS model_name, m.storage_key,
                       m.active AS model_active, v.voice_id, v.display_name,
                       v.gender, v.language, v.active, v.created_at
                FROM ai_tts_voices v
                JOIN ai_tts_models m ON m.id = v.model_id
                WHERE v.id = %s
                """,
                (voice_record_id,),
            )
            return cursor.fetchone()
        finally:
            cursor.close()
    finally:
        connection.close()


def update_tts_voice(
    voice_record_id: int,
    data: dict[str, Any],
) -> dict[str, Any] | None:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                """
                UPDATE ai_tts_voices
                SET display_name = %s, gender = %s, active = %s
                WHERE id = %s
                """,
                (
                    data["display_name"],
                    data["gender"],
                    data["active"],
                    voice_record_id,
                ),
            )
            exists = cursor.rowcount > 0
            if not exists:
                cursor.execute(
                    "SELECT id FROM ai_tts_voices WHERE id = %s",
                    (voice_record_id,),
                )
                exists = cursor.fetchone() is not None
            connection.commit()
        finally:
            cursor.close()
    finally:
        connection.close()
    return get_tts_voice(voice_record_id) if exists else None


def delete_tts_voice(voice_record_id: int) -> bool:
    connection = get_mysql_connection()
    try:
        cursor = connection.cursor()
        try:
            cursor.execute(
                "DELETE FROM ai_tts_voices WHERE id = %s",
                (voice_record_id,),
            )
            deleted = cursor.rowcount > 0
            connection.commit()
            return deleted
        finally:
            cursor.close()
    finally:
        connection.close()


def _decode_voice_ids(value: Any) -> list[str]:
    if isinstance(value, str):
        value = json.loads(value)
    if isinstance(value, list) and all(isinstance(item, str) for item in value):
        return value
    return []
