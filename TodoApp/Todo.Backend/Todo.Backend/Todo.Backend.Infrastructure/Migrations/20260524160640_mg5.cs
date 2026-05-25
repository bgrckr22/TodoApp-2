using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Todo.Backend.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class mg5 : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<double>(
                name: "SourceX",
                table: "Edges",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "SourceY",
                table: "Edges",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "TargetX",
                table: "Edges",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "TargetY",
                table: "Edges",
                type: "float",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "SourceX",
                table: "Edges");

            migrationBuilder.DropColumn(
                name: "SourceY",
                table: "Edges");

            migrationBuilder.DropColumn(
                name: "TargetX",
                table: "Edges");

            migrationBuilder.DropColumn(
                name: "TargetY",
                table: "Edges");
        }
    }
}
