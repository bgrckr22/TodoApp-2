using System.Text.Json;
using System.Text.Json.Serialization;

namespace Todo.Backend.WebAPI.Json;

// SQL Server has no concept of timezone, so EF Core reads every DateTime back as
// DateTimeKind.Unspecified — even though BaseEntity always writes DateTime.UtcNow.
// System.Text.Json then serializes those values without a "Z"/offset suffix, and the
// browser's `new Date(...)` interprets the bare string as local time, shifting every
// timestamp by the client's UTC offset (3 hours early/late for Turkey). These converters
// stamp every DateTime as UTC on the way out so the frontend can convert to local time correctly.

public sealed class UtcDateTimeConverter : JsonConverter<DateTime>
{
    public override DateTime Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        => reader.GetDateTime();

    public override void Write(Utf8JsonWriter writer, DateTime value, JsonSerializerOptions options)
    {
        var utc = value.Kind == DateTimeKind.Utc ? value : DateTime.SpecifyKind(value, DateTimeKind.Utc);
        writer.WriteStringValue(utc);
    }
}

public sealed class UtcNullableDateTimeConverter : JsonConverter<DateTime?>
{
    public override DateTime? Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
        => reader.TokenType == JsonTokenType.Null ? null : reader.GetDateTime();

    public override void Write(Utf8JsonWriter writer, DateTime? value, JsonSerializerOptions options)
    {
        if (value is null)
        {
            writer.WriteNullValue();
            return;
        }

        var utc = value.Value.Kind == DateTimeKind.Utc ? value.Value : DateTime.SpecifyKind(value.Value, DateTimeKind.Utc);
        writer.WriteStringValue(utc);
    }
}
