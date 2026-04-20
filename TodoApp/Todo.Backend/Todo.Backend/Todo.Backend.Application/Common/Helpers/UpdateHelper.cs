namespace Todo.Backend.Application.Common.Helpers;

public static class UpdateHelper
{
    public static void SetIfHasValue<T>(T? value, Action<T> setter) where T : struct
    {
        if (value.HasValue)
            setter(value.Value);
    }

    public static void SetIfNotNull(string? value, Action<string> setter)
    {
        if (value is not null)
            setter(value);
    }
}