using Todo.Backend.Application.Behaviors;
using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
using MediatR;

namespace Todo.Backend.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        // AutoMapper profile scanning
        services.AddAutoMapper(cfg => { }, typeof(DependencyInjection).Assembly);

        // MediatR configuration
        services.AddMediatR(conf =>
        {
            conf.RegisterServicesFromAssemblies(typeof(DependencyInjection).Assembly);
            conf.AddOpenBehavior(typeof(ValidationBehavior<,>));
        });

        // Add FluentValidation validators
        services.AddValidatorsFromAssembly(typeof(DependencyInjection).Assembly);

        return services;
    }
}