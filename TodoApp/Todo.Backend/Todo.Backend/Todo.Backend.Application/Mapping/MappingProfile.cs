using AutoMapper;
using Todo.Backend.Application.Common.Helpers;
using Todo.Backend.Application.Features.Edge.Command.Create;
using Todo.Backend.Application.Features.Node.Command.Create;
using Todo.Backend.Application.Features.Node.Command.Update;
using Todo.Backend.Application.Features.Project.Command.Create;
using Todo.Backend.Application.Features.Tag.Command.Create;
using Todo.Backend.Application.Features.Tag.Command.Update;
using Todo.Backend.Application.Features.Todo.Command.Create;
using Todo.Backend.Application.Features.Todo.Command.Udate;
using Todo.Backend.Application.Features.TodoItem.Command.Create;
using Todo.Backend.Application.Features.TodoItem.Command.Update;
using Todo.Backend.Application.Features.TodoTag.Command.Create;
using Todo.Backend.Application.Features.TodoTag.Command.Delete;
using Todo.Backend.Application.Features.TodoTag.Command.Update;
using Todo.Backend.Domain.Dtos;
using Todo.Backend.Domain.Entities;

namespace Todo.Backend.Application.Mapping;

public sealed class MappingProfile : Profile
{
    public MappingProfile()
    {
        CreateMap<CreateTagCommand, Tag>();
        CreateMap<UpdateTagCommand, Tag>();
        CreateMap<Tag, TagDto>();

        CreateMap<CreateTodoCommand, Domain.Entities.Todo>();
        CreateMap<UpdateTodoCommand, Domain.Entities.Todo>();

        CreateMap<CreateTodoTagCommand, Domain.Entities.Tag>()
                   .ForMember(dest => dest.Id, opt => opt.Ignore());
        CreateMap<CreateTodoTagCommand, Domain.Entities.TodoTag>();
        CreateMap<UpdateTodoTagCommand, TodoTag>();
        CreateMap<DeleteTodoTagCommand, Domain.Entities.Tag>()
                  .ForMember(dest => dest.Id, opt => opt.Ignore());
        CreateMap<DeleteTodoTagCommand, Domain.Entities.TodoTag>();
        CreateMap<DeleteWithItemsCommand, Domain.Entities.Tag>()
                 .ForMember(dest => dest.Id, opt => opt.Ignore());
        CreateMap<DeleteWithItemsCommand, Domain.Entities.TodoTag>();


        CreateMap<CreateProjectCommand, Project>();
        CreateMap<CreateBoardCommand, Board>();
        CreateMap<CreateNodeCommand, Node>();
        CreateMap<CreateEdgeCommand, Edge>();

        CreateMap<Project, ProjectDto>()
            .ForMember(dest => dest.BoardCount,
                opt => opt.MapFrom(src => src.Boards != null ? src.Boards.Count : 0));
        //.ForMember(dest => dest.MemberCount,
        //    opt => opt.MapFrom(src => src.Memberships != null ? src.Memberships.Count : 0));

        CreateMap<Board, BoardDto>();
        CreateMap<Board, BoardDto>();

        CreateMap<Node, NodeDto>().ReverseMap();
        CreateMap<Edge, EdgeDto>().ReverseMap();
        CreateMap<UpdateNodeContentCommand, Node>()
        .ForAllMembers(opt => opt.Condition((src, dest, srcMember) => srcMember != null));
        //burası geliştirilecek daha.
        CreateMap<CreateTodoItemCommand, TodoItem>();

        CreateMap<UpdateTodoItemCommand, TodoItem>()
            .ForAllMembers(opt =>
                opt.Condition((src, dest, srcMember) => srcMember != null));

        CreateMap<TodoItem, TodoItemDto>().ReverseMap();

        CreateMap<Project, ProjectDto>();
        CreateMap<Board, BoardDto>()
            .ForMember(d => d.Id, o => o.MapFrom(s => s.Id))
            .ForMember(d => d.Name, o => o.MapFrom(s => s.Name));

        CreateMap<Project, ProjectDto>()
            .ForMember(d => d.BoardCount, o => o.MapFrom(s => s.Boards != null ? s.Boards.Count : 0))
            .ForMember(d => d.MemberCount, o => o.Ignore())
            .ForMember(d => d.StarCount, o => o.MapFrom(s => s.Stars != null ? s.Stars.Count : 0))
            .ForMember(d => d.CommentCount, o => o.Ignore())
            .ForMember(d => d.IsStarred, o => o.Ignore())
            .ForMember(d => d.Tags, o => o.MapFrom(s => TagHelper.Parse(s.Tags)))
            .ForMember(d => d.Boards, o => o.MapFrom(s => s.Boards));
    }
}
