using Todo.Backend.WebAPI.Hubs;
using Todo.Backend.WebAPI.Json;
using Todo.Backend.WebAPI.Services;
using DefaultCorsPolicyNugetPackage;
using HealthChecks.UI.Client;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.OData;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.OpenApi.Models;
using System.Threading.RateLimiting;
using Todo.Backend.Application;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Infrastructure;
using Todo.Backend.WebAPI.Middlewares;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
});

// CORS — SignalR WebSockets require AllowCredentials + specific origin (no wildcard)
builder.Services.AddCors(opt =>
{
    opt.AddDefaultPolicy(policy =>
        policy.WithOrigins("http://localhost:4200", "https://localhost:4200")
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials());          // ← required for SignalR WS
});

// SignalR — no extra NuGet needed (included in ASP.NET Core SDK)
builder.Services.AddSignalR(opt =>
{
    opt.EnableDetailedErrors = true;        // remove in production
    opt.MaximumReceiveMessageSize = 512_000; // 512 KB max per message
});
builder.Services.AddApplication();
builder.Services.AddInfrastructure(builder.Configuration);

builder.Services.AddExceptionHandler<ExceptionHandler>();
builder.Services.AddProblemDetails();

builder.Services.AddHttpClient();
builder.Services.AddControllers()
    .AddJsonOptions(opt =>
    {
        opt.JsonSerializerOptions.Converters.Add(new UtcDateTimeConverter());
        opt.JsonSerializerOptions.Converters.Add(new UtcNullableDateTimeConverter());
        opt.JsonSerializerOptions.ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles;
    })
    .AddOData(action =>
{
    action.EnableQueryFeatures();
});
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<IUserContext, UserContext>();
builder.Services.AddScoped<INotificationPusher, SignalRNotificationPusher>();
builder.Services.AddScoped<ICommentBroadcaster, SignalRCommentBroadcaster>();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(setup =>
{
    var jwtSecuritySheme = new OpenApiSecurityScheme
    {
        BearerFormat = "JWT",
        Name = "JWT Authentication",
        In = ParameterLocation.Header,
        Type = SecuritySchemeType.Http,
        Scheme = JwtBearerDefaults.AuthenticationScheme,
        Description = "Put **_ONLY_** yourt JWT Bearer token on textbox below!",

        Reference = new OpenApiReference
        {
            Id = JwtBearerDefaults.AuthenticationScheme,
            Type = ReferenceType.SecurityScheme
        }
    };

    setup.AddSecurityDefinition(jwtSecuritySheme.Reference.Id, jwtSecuritySheme);

    setup.AddSecurityRequirement(new OpenApiSecurityRequirement
                {
                    { jwtSecuritySheme, Array.Empty<string>() }
                });
});

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;

    // Auth endpoints (login/register/forgot-password/reset-password) get a much
    // tighter per-IP limit to slow down brute-force/credential-stuffing attempts.
    options.AddPolicy("fixed", httpContext =>
    {
        var ip = httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown";

        if (httpContext.Request.Path.StartsWithSegments("/api/Auth"))
        {
            return RateLimitPartition.GetFixedWindowLimiter($"auth:{ip}", _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 10,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
            });
        }

        return RateLimitPartition.GetFixedWindowLimiter($"general:{ip}", _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = 100,
            Window = TimeSpan.FromSeconds(1),
            QueueLimit = 100,
            QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
        });
    });
});

var app = builder.Build();

app.ApplyMigrations();
using (var scope = app.Services.CreateScope())
{
    var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("DatabaseStartup");
    try
    {
        var database = scope.ServiceProvider.GetRequiredService<Todo.Backend.Infrastructure.Context.ApplicationDbContext>();
        database.Database.EnsureCreated();
        logger.LogInformation("PetTrack database is ready.");
    }
    catch (Exception exception)
    {
        logger.LogError(exception, "PetTrack database could not be initialized. Check the SqlServer connection string.");
    }
}

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();
app.UseResponseCompression();

app.UseCors();

app.UseAuthentication();
app.UseAuthorization();

app.UseRateLimiter();
app.UseExceptionHandler();

app.MapControllers().RequireRateLimiting("fixed");

// ── SignalR hub ──────────────────────────────────────────────────────────
// JWT for WebSocket connections arrives as ?access_token=... query param
// (browsers can't set Authorization header on WebSocket upgrades).
// JwtTokenOptionsSetup.OnMessageReceived reads it from the query string.
app.MapHub<BoardHub>("/hub/board").RequireAuthorization();
app.MapHub<NotificationHub>("/hub/notifications").RequireAuthorization();
app.MapHub<CommentHub>("/hub/comments").RequireAuthorization();

ExtensionsMiddleware.SeedRoles(app);
ExtensionsMiddleware.CreateFirstUser(app);
ExtensionsMiddleware.BackfillUserRoles(app);

app.MapHealthChecks("/health-check", new HealthCheckOptions
{
    ResponseWriter = UIResponseWriter.WriteHealthCheckUIResponse,
    ResultStatusCodes =
    {
        [HealthStatus.Healthy] = StatusCodes.Status200OK,
        [HealthStatus.Degraded] = StatusCodes.Status200OK,
        [HealthStatus.Unhealthy] = StatusCodes.Status503ServiceUnavailable,
    }
});

app.Run();
